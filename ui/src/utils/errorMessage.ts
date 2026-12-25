import { ConnectError } from '@connectrpc/connect';

export function errorMessage(cause: unknown) {
  if (cause instanceof ConnectError && cause.rawMessage) return cause.rawMessage;
  return cause instanceof Error ? cause.message : String(cause);
}
