import { CONFIRMATION_IN_PROGRESS_ERROR_MESSAGE } from 'lib/constants';
import { t } from 'lib/i18n';
import { IntercomError, UNHANDLED_REQUEST_ERROR_MESSAGE } from 'lib/intercom/helpers';

export const isConfirmationExpiredError = (error: unknown): boolean =>
  error instanceof IntercomError && error.message === UNHANDLED_REQUEST_ERROR_MESSAGE;

const isConfirmationInProgressError = (error: unknown): boolean =>
  error instanceof IntercomError && error.message === CONFIRMATION_IN_PROGRESS_ERROR_MESSAGE;

export const getConfirmationErrorMessage = (error: unknown): string | undefined => {
  if (isConfirmationExpiredError(error)) return t('confirmationExpiredError');
  if (isConfirmationInProgressError(error)) return t('confirmationInProgressError');

  return undefined;
};
