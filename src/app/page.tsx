export const dynamic = 'force-dynamic';

/**
 * Admin workspace is fail-closed until dedicated admin session verification,
 * MFA, per-action authorization and audit logging have been implemented.
 * This screen never exposes moderation data or offers a fake login.
 */
export default function AdminUnavailable() {
  // Staff sign-in (email code + authenticator) once the deployment enables it.
  if(process.env.SERVICES_ADMIN_ENABLE_MODERATION_BFF==='enabled'&&
     process.env.SERVICES_ADMIN_ENABLE_LOGIN==='enabled'){
    return <main className="page">
      <section className="panel">
        <div className="brand">Services <span>Admin</span></div>
        <div className="status"><span aria-hidden="true" className="dot" /> Restricted workspace</div>
        <h1>Платформа қызметкерлеріне арналған</h1>
        <p lang="ru" className="translation">Только для сотрудников платформы. Вход по коду на почту и коду из приложения-аутентификатора.</p>
        <p><a href="/login">Кіру / Войти</a> · <a href="/moderation">Модерация</a></p>
      </section>
    </main>;
  }
  return <main className="page">
    <section className="panel" role="status">
      <div className="brand">Services <span>Admin</span></div>
      <div className="status"><span aria-hidden="true" className="dot" /> Restricted workspace</div>
      <h1>Әкімшілік панель әзірленуде</h1>
      <p>Қауіпсіз авторизация және администратор рұқсаттары іске қосылғаннан кейін ғана бұл бөлім ашылады.</p>
      <p lang="ru" className="translation">Административная панель будет доступна после настройки безопасного входа и проверки прав.</p>
      <small>Доступ к данным и операциям не предоставляется.</small>
    </section>
  </main>;
}
