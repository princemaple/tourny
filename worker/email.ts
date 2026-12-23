type Text = {subject: string; intro: string; note: (minutes: number) => string};

const TEXTS: Record<string, Text> = {
  en: {
    subject: 'Sign in to Tourny',
    intro: 'Open this link to sign in to Tourny:',
    note: n => `It works once, for ${n} minutes. If you didn't ask for it, ignore this email.`,
  },
  de: {
    subject: 'Bei Tourny anmelden',
    intro: 'Öffne diesen Link, um dich bei Tourny anzumelden:',
    note: n =>
      `Er funktioniert einmal und ${n} Minuten lang. Wenn du ihn nicht angefordert hast, ignoriere diese E-Mail.`,
  },
  es: {
    subject: 'Inicia sesión en Tourny',
    intro: 'Abre este enlace para iniciar sesión en Tourny:',
    note: n =>
      `Funciona una sola vez, durante ${n} minutos. Si no lo has pedido, ignora este correo.`,
  },
  fr: {
    subject: 'Connexion à Tourny',
    intro: 'Ouvrez ce lien pour vous connecter à Tourny :',
    note: n =>
      `Il fonctionne une seule fois, pendant ${n} minutes. Si vous ne l'avez pas demandé, ignorez cet e-mail.`,
  },
  it: {
    subject: 'Accedi a Tourny',
    intro: 'Apri questo link per accedere a Tourny:',
    note: n =>
      `Funziona una sola volta, per ${n} minuti. Se non l'hai richiesto, ignora questa email.`,
  },
  ru: {
    subject: 'Вход в Tourny',
    intro: 'Откройте эту ссылку, чтобы войти в Tourny:',
    note: n =>
      `Ссылка сработает один раз в течение ${n} минут. Если вы её не запрашивали, проигнорируйте это письмо.`,
  },
  zh: {
    subject: '登录 Tourny',
    intro: '打开此链接即可登录 Tourny：',
    note: n => `链接仅可使用一次，${n} 分钟内有效。如果不是你本人申请的，请忽略此邮件。`,
  },
  ja: {
    subject: 'Tourny にログイン',
    intro: '次のリンクを開くと Tourny にログインできます：',
    note: n =>
      `リンクは1回のみ、${n}分間有効です。心当たりがない場合は、このメールを無視してください。`,
  },
  ko: {
    subject: 'Tourny 로그인',
    intro: '아래 링크를 열면 Tourny에 로그인됩니다:',
    note: n =>
      `링크는 ${n}분 동안 한 번만 사용할 수 있습니다. 요청하지 않으셨다면 이 메일을 무시하세요.`,
  },
};

/** The sign-in email in the language of the page that asked for it. */
export function signInEmail(lang: string, link: string, minutes: number) {
  const {subject, intro, note} = Object.hasOwn(TEXTS, lang) ? TEXTS[lang] : TEXTS['en'];
  return {
    subject,
    text: `${intro}\n\n${link}\n\n${note(minutes)}`,
    html: `<p>${intro}</p><p><a href="${link}">${subject}</a></p><p>${note(minutes)}</p>`,
  };
}
