exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumn('listings', {
    nearby_sync_status: { type: 'varchar(20)', notNull: true, default: 'not_requested' },
    nearby_sync_updated_at: { type: 'timestamptz' },
  });
  pgm.addConstraint('listings', 'listings_nearby_sync_status_check', {
    check: "nearby_sync_status IN ('not_requested', 'pending_sync', 'synced')",
  });
  pgm.addColumn('nearby_places', {
    address: { type: 'text' },
    retrieved_at: { type: 'timestamptz', notNull: true, default: pgm.func('current_timestamp') },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn('nearby_places', ['address', 'retrieved_at']);
  pgm.dropConstraint('listings', 'listings_nearby_sync_status_check');
  pgm.dropColumn('listings', ['nearby_sync_status', 'nearby_sync_updated_at']);
};
