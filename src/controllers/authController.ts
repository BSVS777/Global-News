import type { RequestHandler, Response } from 'express';
import type { Pool } from 'pg';
import { authCookieOptions, TOKEN_COOKIE } from '../config/authCookie';
import { AppError } from '../errors/AppError';
import { asyncHandler } from '../middlewares/asyncHandler';
import type { AuthService } from '../services/authService';
import { getPlans } from '../services/planService';
import type { AuthConfig, RoleName } from '../types/auth';
import { fieldErrors, loginSchema, registerSchema } from '../validators/authValidators';
import { ROLE_LABELS, toPlanView } from './viewModels';

// Where each role lands after signing in; the destination pages arrive in later tasks.
const DASHBOARD_BY_ROLE: Record<RoleName, string> = {
  client: '/',
  advertiser: '/ads/mine',
  admin: '/admin',
};

export interface AuthControllerDeps {
  pool: Pool;
  authService: AuthService;
  config: AuthConfig;
}

type FormValues = Record<string, string>;

interface RegisterForm {
  values?: FormValues;
  errors?: Record<string, string>;
  error?: string | null;
}

/** Only the listed text fields are echoed back, so passwords are never re-rendered. */
function pickValues(body: unknown, keys: string[]): FormValues {
  const source = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const values: FormValues = {};
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string') values[key] = value;
  }
  return values;
}

export function createAuthController({ pool, authService, config }: AuthControllerDeps) {
  const setSession = (res: Response, userId: number): void => {
    res.cookie(TOKEN_COOKIE, authService.issueToken(userId), authCookieOptions(config.nodeEnv));
  };

  async function renderRegister(res: Response, status: number, form: RegisterForm = {}): Promise<void> {
    const plans = (await getPlans(pool)).map(toPlanView);
    res.status(status).render('register', {
      title: 'Crear cuenta',
      plans,
      roles: [
        { value: 'client', label: ROLE_LABELS.client },
        { value: 'advertiser', label: ROLE_LABELS.advertiser },
      ],
      values: form.values ?? {},
      errors: form.errors ?? {},
      error: form.error ?? null,
    });
  }

  function renderLogin(res: Response, status: number, values: FormValues = {}, error: string | null = null): void {
    res.status(status).render('login', { title: 'Iniciar sesión', values, error });
  }

  const showRegister: RequestHandler = asyncHandler(async (req, res) => {
    if (req.user) return res.redirect('/dashboard');
    await renderRegister(res, 200);
  });

  const register: RequestHandler = asyncHandler(async (req, res) => {
    const values = pickValues(req.body, ['name', 'email', 'role', 'plan_id']);
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return renderRegister(res, 400, { values, errors: fieldErrors(parsed.error), error: 'Revisa los campos marcados.' });
    }

    const { plan_id: planId, ...rest } = parsed.data;
    try {
      const user = await authService.register({ ...rest, planId });
      setSession(res, user.id);
      return res.redirect('/dashboard');
    } catch (err) {
      // 400 (unknown plan) and 409 (duplicate email) are user-fixable, so they are shown on the form.
      if (err instanceof AppError && (err.status === 400 || err.status === 409)) {
        return renderRegister(res, err.status, { values, error: err.message });
      }
      throw err;
    }
  });

  const showLogin: RequestHandler = (req, res) => {
    if (req.user) return res.redirect('/dashboard');
    renderLogin(res, 200);
  };

  const login: RequestHandler = asyncHandler(async (req, res) => {
    const values = pickValues(req.body, ['email']);
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return renderLogin(res, 400, values, 'Ingresa tu correo y contraseña.');

    try {
      const { user } = await authService.login(parsed.data.email, parsed.data.password);
      setSession(res, user.id);
      return res.redirect('/dashboard');
    } catch (err) {
      if (err instanceof AppError && err.status === 401) return renderLogin(res, 401, values, err.message);
      throw err;
    }
  });

  const logout: RequestHandler = (_req, res) => {
    res.clearCookie(TOKEN_COOKIE, authCookieOptions(config.nodeEnv));
    res.redirect('/');
  };

  /** Role-based landing; mounted behind requireAuth, so `req.user` is set. */
  const dashboard: RequestHandler = (req, res) => {
    const role = req.user?.role ?? 'client';
    res.redirect(DASHBOARD_BY_ROLE[role]);
  };

  const plans: RequestHandler = asyncHandler(async (_req, res) => {
    const list = (await getPlans(pool)).map(toPlanView);
    res.render('plans', { title: 'Planes', plans: list });
  });

  return { showRegister, register, showLogin, login, logout, dashboard, plans };
}
