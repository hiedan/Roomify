exports.up = (pgm) => {
  pgm.addColumn('users', {
    session_version: { type: 'bigint', notNull: true, default: 0 },
  });
  pgm.addColumn('admin_action_audits', {
    reason: { type: 'varchar(500)' },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn('admin_action_audits', ['reason']);
  pgm.dropColumn('users', ['session_version']);
};
