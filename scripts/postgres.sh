set -eu
export PATH="/opt/homebrew/opt/bison/bin:$PATH"
prefix="$PWD/runtime/postgres"
mkdir -p .build
cd .build
test -f pg.tar.bz2 || curl -fsSLo pg.tar.bz2 https://ftp.postgresql.org/pub/source/v17.9/postgresql-17.9.tar.bz2
test -f vec.tar.gz || curl -fsSLo vec.tar.gz https://codeload.github.com/pgvector/pgvector/tar.gz/refs/tags/v0.8.2
echo '3b9a62538a8da151e807a3ddb1198e8605f2032544d78f403ae883d27ecf1ee4  pg.tar.bz2
69f4019389af05dc1c9548deb8628e62878e6e207c03907f2b8af2016472cdaa  vec.tar.gz' | shasum -a 256 -c -
tar xf pg.tar.bz2
tar xf vec.tar.gz
cd postgresql-17.9
./configure --prefix="$prefix" --without-icu --without-readline --without-zlib CFLAGS="-O1"
make -j10
make install
cp COPYRIGHT "$prefix/"
cd ../pgvector-0.8.2
make -j8 PG_CONFIG="$prefix/bin/pg_config" OPTFLAGS=""
make install PG_CONFIG="$prefix/bin/pg_config"
cp LICENSE "$prefix/pgvector-LICENSE"
