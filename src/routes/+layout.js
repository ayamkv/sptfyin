export function load({ data, url }) {
	return { ...data, pathname: url.pathname };
}
