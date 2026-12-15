export const RUNTIME_MESSAGE = {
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
  | GoBackMessage
  | OpenOptionsMessage;

export type RuntimeResponse =
  | {
      ok: true;
    }
  | {
      ok: false;
      error: string;
    };
