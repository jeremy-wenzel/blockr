import type { Activation } from './activation';

export const RUNTIME_MESSAGE = {
  getActivation: 'activation/get',
  setActivation: 'activation/set',
  goBack: 'navigation/go-back',
  openOptions: 'navigation/open-options',
  proceed: 'navigation/proceed',
} as const;

export type ProceedNavigationMessage = {
  type: typeof RUNTIME_MESSAGE.proceed;
  targetUrl: string;
};

export type GoBackMessage = {
  type: typeof RUNTIME_MESSAGE.goBack;
};

export type OpenOptionsMessage = {
  type: typeof RUNTIME_MESSAGE.openOptions;
};

export type RuntimeMessage =
  | ProceedNavigationMessage
  | { type: typeof RUNTIME_MESSAGE.getActivation }
  | { type: typeof RUNTIME_MESSAGE.setActivation; enabled: boolean; durationMinutes: number | null }
  | GoBackMessage
  | OpenOptionsMessage;

export type RuntimeResponse =
  | {
      ok: true;
      activation?: Activation;
    }
  | {
      ok: false;
      error: string;
    };
