import { redirect, error } from '@sveltejs/kit';
import { isAdminAuthorized } from '$lib/server/admin-auth';
import { LOGIN_PATH } from '$lib/server/auth-flow';

export const load = ({ locals }) => {
	if (!locals.user) throw redirect(302, LOGIN_PATH);
	if (!isAdminAuthorized(locals).allowed) throw error(403, 'Admin access required');
	return { user: locals.user };
};
