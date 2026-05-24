import {
  SUSPENSION_DURATION_OPTIONS_MINUTES,
  type SuspensionDurationMinutes,
  type SuspensionSnapshot,
  type SuspensionState,
} from './rules';

export const RUNTIME_MESSAGE = {
  clearSuspension: 'suspension/clear',
  getSuspensionState: 'suspension/get-state',
  goBack: 'navigation/go-back',
  openOptions: 'navigation/open-options',
  proceed: 'navigation/proceed',
  setSuspension: 'suspension/set',
} as const;

export const POPUP_SUSPENSION_MINUTES = SUSPENSION_DURATION_OPTIONS_MINUTES;

export type PopupSuspensionMinutes = SuspensionDurationMinutes;

export type ProceedNavigationMessage = {
  type: typeof RUNTIME_MESSAGE.proceed;
  targetUrl: string;
};

export type GetSuspensionStateMessage = {
  type: typeof RUNTIME_MESSAGE.getSuspensionState;
};

export type SetSuspensionMessage = {
  type: typeof RUNTIME_MESSAGE.setSuspension;
  durationMinutes: PopupSuspensionMinutes;
};

export type ClearSuspensionMessage = {
  type: typeof RUNTIME_MESSAGE.clearSuspension;
};

export type GoBackMessage = {
  type: typeof RUNTIME_MESSAGE.goBack;
};

export type OpenOptionsMessage = {
  type: typeof RUNTIME_MESSAGE.openOptions;
};

export type RuntimeMessage =
  | ProceedNavigationMessage
  | GetSuspensionStateMessage
  | SetSuspensionMessage
  | ClearSuspensionMessage
  | GoBackMessage
  | OpenOptionsMessage;

export type RuntimeResponse =
  | {
      ok: true;
      suspensionState?: SuspensionState;
      suspensionSnapshot?: SuspensionSnapshot;
    }
  | {
      ok: false;
      error: string;
    };
