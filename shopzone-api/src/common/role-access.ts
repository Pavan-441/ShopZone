import { ForbiddenException } from '@nestjs/common';
import type { RoleOperation } from '../settings/role-operations';
import type { AuthUser } from './decorators/current-user.decorator';

type Caller = Pick<AuthUser, 'customRolePermissions'>;

/** Whether the caller's custom role allows the action. Without a custom role, only `@Roles` and the module decide. */
export const hasOperation = (
  caller: Caller,
  operation: RoleOperation,
): boolean =>
  !caller.customRolePermissions ||
  caller.customRolePermissions.operations.includes(operation);

/** For a route where the action depends on the record or the request; otherwise use `@RequireOperation`. */
export function assertOperation(
  caller: Caller,
  operation: RoleOperation,
): void {
  if (!hasOperation(caller, operation))
    throw new ForbiddenException(
      `Your role does not allow this action (${operation})`,
    );
}
