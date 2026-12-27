// UC-05: profile pictures live in Supabase Storage; the account keeps the public URL.
exports.up = (pgm) => {
  pgm.addColumn('users', { avatar_url: { type: 'text' } });
  pgm.sql(`INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', true)
    ON CONFLICT (id) DO NOTHING`);
};

// The bucket and its files are kept: dropping a column must not delete uploads.
exports.down = (pgm) => {
  pgm.dropColumn('users', 'avatar_url');
};
