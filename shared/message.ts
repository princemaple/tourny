/** Text with {placeholders}. With plural forms, the `count` parameter picks one. */
export type Message = string | ({other: string} & Partial<Record<Intl.LDMLPluralRule, string>>);
export type Params = Record<string, string | number>;

const rules = new Map<string, Intl.PluralRules>();
function pluralRule(lang: string, type: Intl.PluralRuleType) {
  const key = `${lang} ${type}`;
  let rule = rules.get(key);
  if (!rule) rules.set(key, (rule = new Intl.PluralRules(lang, {type})));
  return rule;
}

export function format(
  message: Message,
  params: Params = {},
  lang = 'en',
  type: Intl.PluralRuleType = 'cardinal',
): string {
  const text =
    typeof message === 'string'
      ? message
      : (message[pluralRule(lang, type).select(Number(params['count']))] ?? message.other);
  return text.replace(/\{(\w+)\}/g, (all, name: string) => String(params[name] ?? all));
}
