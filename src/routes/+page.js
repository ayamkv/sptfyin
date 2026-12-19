import { fetchHomeLinks, publicTab } from '$lib/public-tabs';

export const load = publicTab('home', fetchHomeLinks);
