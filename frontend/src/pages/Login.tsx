import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/layout';
import { DEPARTMENTS } from '@/types';
import {
  Mail,
  Lock,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Flame,
  BarChart3,
  User as UserIcon,
  Building2,
} from 'lucide-react';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signIn, signUp } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        await signUp(email, password, fullName || email.split('@')[0], department);
      }
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Ошибка входа');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute -left-32 top-1/4 h-80 w-80 rounded-full bg-brand-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-amber-400/20 blur-3xl" />

      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle />
      </div>

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[28px] border border-ink-200/70 dark:border-ink-800/70 bg-white/80 dark:bg-ink-900/70 shadow-lift backdrop-blur-xl lg:grid-cols-[1.05fr_1fr] animate-fade-up">
        {/* Brand panel */}
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-ink-900 via-ink-950 to-brand-900 p-10 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand-500/40 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-amber-400/25 blur-3xl" />
          <div className="relative">
            <div className="inline-flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-2.5 backdrop-blur">
              <Logo compact className="[&_span:first-child]:text-white" />
            </div>
            <h1 className="mt-10 font-display text-4xl font-extrabold leading-tight tracking-tight">
              Государственный <br />
              <span className="bg-gradient-to-r from-rose-300 via-amber-300 to-amber-200 bg-clip-text text-transparent">
                пожарный надзор
              </span>{' '}
              под контролем
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-300">
              Единый реестр юридических лиц, многоэтажных домов, пожаров и возгораний.
              Сроки проверок и актов — по Закону ПМР.
            </p>
          </div>

          <div className="relative mt-10 grid grid-cols-1 gap-3">
            {[
              { icon: Building2, title: 'Все реестры в одном месте', desc: 'Юр. лица, многоэтажки, пожары, возгорания' },
              { icon: BarChart3, title: 'Контроль сроков', desc: 'Акты, предписания, усиленный контроль' },
              { icon: ShieldCheck, title: 'Доступ по ролям', desc: 'Инспектор, руководитель, администратор' },
            ].map((f) => (
              <div key={f.title} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-amber-300">
                  <f.icon className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <p className="text-[13px] font-semibold">{f.title}</p>
                  <p className="text-[11px] text-ink-400">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Form panel */}
        <div className="p-7 sm:p-10">
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <Logo />
          </div>

          <div className="mb-7">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 dark:bg-brand-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-brand-700 dark:text-rose-300">
              <Flame className="h-3.5 w-3.5" />
              ПожНадзор
            </span>
            <h2 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-ink-900 dark:text-white">
              {mode === 'login' ? 'Вход в систему' : 'Создание аккаунта'}
            </h2>
            <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
              {mode === 'login'
                ? 'Введите служебную почту и пароль'
                : 'Заполните данные — роль назначит администратор'}
            </p>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300 animate-fade-in">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="label">ФИО</label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="input-field pl-10"
                      placeholder="Иванов Иван Иванович"
                    />
                  </div>
                </div>
                <div>
                  <label className="label">Подразделение</label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                    <select
                      value={department}
                      onChange={(e) => setDepartment(e.target.value as any)}
                      className="input-field pl-10 appearance-none"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="label">Электронная почта</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field pl-10"
                  placeholder="name@example.com"
                />
              </div>
            </div>
            <div>
              <label className="label">Пароль</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pl-10"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <Button type="submit" loading={loading} className="w-full !py-3 !rounded-xl !bg-gradient-to-br !from-brand-500 !to-brand-700 !shadow-[0_10px_24px_-10px_rgba(225,29,72,.8)]">
              {mode === 'login' ? 'Войти в систему' : 'Создать аккаунт'}
              {!loading && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-500 dark:text-ink-400">
            {mode === 'login' ? 'Ещё нет аккаунта? ' : 'Уже есть аккаунт? '}
            <button
              type="button"
              onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
              className="font-semibold text-brand-600 dark:text-rose-300 hover:underline"
            >
              {mode === 'login' ? 'Регистрация' : 'Войти'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
