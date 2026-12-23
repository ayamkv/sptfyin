/// <reference path="../pb_data/types.d.ts" />

// Public stats pages filter analytics by the link relation. Without this index,
// each stats request scans the full analytics table before returning page one.
const INDEX_NAME = 'idx_analytics_author_created';
const INDEX_SQL = `CREATE INDEX \`${INDEX_NAME}\` ON \`analytics\` (\`author\`, \`created\`)`;

migrate(
	(app) => {
		const analytics = app.findCollectionByNameOrId('analytics');
		analytics.indexes = analytics.indexes.filter((existing) => !existing.includes(INDEX_NAME));
		analytics.indexes.push(INDEX_SQL);
		return app.save(analytics);
	},
	(app) => {
		const analytics = app.findCollectionByNameOrId('analytics');
		analytics.indexes = analytics.indexes.filter((existing) => !existing.includes(INDEX_NAME));
		return app.save(analytics);
	}
);
