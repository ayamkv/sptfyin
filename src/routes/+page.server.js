export const load = async ({ fetch }) => {
	try {
		const response = await fetch('/api/home-data');
		if (!response.ok) {
			return {
				homeData: null,
				homeDataLoaded: false
			};
		}

		const homeData = await response.json();
		return {
			homeData: {
				totalLinkCreated: homeData.totalLinkCreated ?? null,
				totalClicks: homeData.totalClicks ?? null,
				top: Array.isArray(homeData.top) ? homeData.top : [],
				recent: Array.isArray(homeData.recent) ? homeData.recent : []
			},
			homeDataLoaded: true
		};
	} catch {
		return {
			homeData: null,
			homeDataLoaded: false
		};
	}
};
