/// <reference path="../pb_data/types.d.ts" />

// Adds SQLite indexes to accelerate /api/admin/stats range queries,
// MIN(created) lookups, top-link sorting, and covering-index country/click counts.

const ANALYTICS_INDEXES = [
	{
		name: 'idx_analytics_created',
		sql: 'CREATE INDEX `idx_analytics_created` ON `analytics` (`created`)'
	},
	{
		name: 'idx_analytics_created_country',
		sql: 'CREATE INDEX `idx_analytics_created_country` ON `analytics` (`created`, `utm_country`)'
	}
];

const RANDOM_SHORT_INDEXES = [
	{
		name: 'idx_random_short_created',
		sql: 'CREATE INDEX `idx_random_short_created` ON `random_short` (`created`)'
	},
	{
		name: 'idx_random_short_utm_view',
		sql: 'CREATE INDEX `idx_random_short_utm_view` ON `random_short` (`utm_view` DESC)'
	}
];

migrate(
	(app) => {
		const analytics = app.findCollectionByNameOrId('analytics');
		for (const idx of ANALYTICS_INDEXES) {
			analytics.indexes = analytics.indexes.filter((existing) => !existing.includes(idx.name));
			analytics.indexes.push(idx.sql);
		}
		app.save(analytics);

		const randomShort = app.findCollectionByNameOrId('random_short');
		for (const idx of RANDOM_SHORT_INDEXES) {
			randomShort.indexes = randomShort.indexes.filter((existing) => !existing.includes(idx.name));
			randomShort.indexes.push(idx.sql);
		}
		return app.save(randomShort);
	},
	(app) => {
		const analytics = app.findCollectionByNameOrId('analytics');
		analytics.indexes = analytics.indexes.filter(
			(existing) => !ANALYTICS_INDEXES.some((idx) => existing.includes(idx.name))
		);
		app.save(analytics);

		const randomShort = app.findCollectionByNameOrId('random_short');
		randomShort.indexes = randomShort.indexes.filter(
			(existing) => !RANDOM_SHORT_INDEXES.some((idx) => existing.includes(idx.name))
		);
		return app.save(randomShort);
	}
);
