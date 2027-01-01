exports.up = (pgm) => {
  pgm.addColumn('landlord_requests', {
    citizen_id: { type: 'varchar(12)' },
    permanent_address: { type: 'varchar(255)' },
    id_front_image: { type: 'bytea' },
    id_front_image_mime: { type: 'varchar(30)' },
    id_back_image: { type: 'bytea' },
    id_back_image_mime: { type: 'varchar(30)' },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn('landlord_requests', [
    'citizen_id', 'permanent_address', 'id_front_image', 'id_front_image_mime',
    'id_back_image', 'id_back_image_mime',
  ]);
};
