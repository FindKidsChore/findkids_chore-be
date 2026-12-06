import type { SendPushPayload } from '@findkids/ts-types';
import vi from './locales/vi.json';
import en from './locales/en.json';
import catalogVi from './catalog/vi.json';
import catalogEn from './catalog/en.json';

const catalog: Record<string, { vi: Record<string, string>; en: Record<string, string> }> = {
  task: { vi: catalogVi, en: catalogEn },
  badge: { vi: catalogVi, en: catalogEn },
};

export function otpCopy(language?: string | null) {
  return language === 'vi' ? vi.otp : en.otp;
}

export function localizePush(payload: SendPushPayload, language?: string | null) {
  const { template, title, body } = payload;
  if (!template || template.key === 'otp' || !Object.hasOwn(vi, template.key)) {
    return { title, body };
  }
  const key = template.key as Exclude<keyof typeof vi, 'otp'>;
  const copy = (language === 'vi' ? vi : en)[key] ?? vi[key];
  const replace = (value: string) => value.replace(/\{(\w+)\}/g, (placeholder, param: string) => {
    const value = template.params?.[param];
    if (typeof value === 'number') {
      const number = new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'en-US').format(value);
      if (param === 'stars' && language !== 'vi') return `${number} ${value === 1 ? 'star' : 'stars'}`;
      return number;
    }
    const id = template.params?.[`${param}CatalogId`];
    if (typeof id === 'string' && catalog[param] && Object.hasOwn(catalogVi, id) && catalog[param].vi[id] === value) {
      return catalog[param][language === 'vi' ? 'vi' : 'en'][id] ?? value;
    }
    return value ?? placeholder;
  });
  return { title: replace(copy.title), body: replace(copy.body) };
}
