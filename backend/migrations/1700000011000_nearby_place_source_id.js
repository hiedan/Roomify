exports.up = (pgm) => {
  pgm.addColumn('nearby_places', {
    source_place_id: { type: 'varchar(255)' },
  });
  pgm.sql('UPDATE nearby_places SET source_place_id = google_place_id WHERE google_place_id IS NOT NULL');
};

exports.down = (pgm) => {
  pgm.dropColumn('nearby_places', 'source_place_id');
};
