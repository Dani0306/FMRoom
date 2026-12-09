// Rules the accept form checks in the browser first, so it answers at once. The database
// enforces the same ones (A1's username check, Auth's minimum password length).
export const USERNAME_RULE = /^[a-z0-9._]{3,20}$/
export const PASSWORD_MIN = 8
export const DISPLAY_NAME_MAX = 60
