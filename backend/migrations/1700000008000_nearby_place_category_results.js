exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable('nearby_place_sync_results', {
    listing_id: { type: 'bigint', notNull: true, references: 'listings', onDelete: 'CASCADE' },
    category: { type: 'varchar(50)', notNull: true },
    status: { type: 'varchar(20)', notNull: true },
    retrieved_at: { type: 'timestamptz', notNull: true, default: pgm.func('current_timestamp') },
  });
  pgm.addConstraint('nearby_place_sync_results', 'nearby_place_sync_results_pkey', {
    primaryKey: ['listing_id', 'category'],
  });
  pgm.addConstraint('nearby_place_sync_results', 'nearby_place_sync_results_category_check', {
    check: "category IN ('education', 'bach_hoa_xanh')",
  });
  pgm.addConstraint('nearby_place_sync_results', 'nearby_place_sync_results_status_check', {
    check: "status IN ('found', 'no_locations')",
  });
  pgm.sql(`REVOKE ALL ON TABLE public.nearby_place_sync_results FROM PUBLIC;
    DO $roomify$
    DECLARE api_role text;
    BEGIN
      FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
          EXECUTE format('REVOKE ALL ON TABLE public.nearby_place_sync_results FROM %I', api_role);
        END IF;
      END LOOP;
    END $roomify$;`);
};

exports.down = (pgm) => {
  pgm.dropTable('nearby_place_sync_results');
};
