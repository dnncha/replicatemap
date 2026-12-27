#!/usr/bin/env bash
set -euo pipefail
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
work=$(mktemp -d)
export work
trap 'rm -rf "$work"' EXIT
(
cd "$work"
fetch_pkg(){
  pkg=$1
  local path digest

  path=$(apt-cache show "$pkg" | awk '/^Filename:/ && !printed {print $2;printed=1}')
  digest=$(apt-cache show "$pkg" | awk '/^SHA256:/ && !printed {print $2;printed=1}')
  curl -fsSL --retry 2 "https://deb.debian.org/debian/$path" -o "$pkg.deb"
  echo "$digest  $pkg.deb" | sha256sum --check
}
for pkg in r-base-core r-cran-statmod libblas3 liblapack3 libgfortran5 libpaper1; do fetch_pkg "$pkg" & done
wait
for pkg in *.deb; do dpkg-deb -x "$pkg" .; done
)
export R_HOME="$work/usr/lib/R" R_LIBS="$work/usr/lib/R/site-library"
export LD_LIBRARY_PATH="$R_HOME/lib:$work/usr/lib/x86_64-linux-gnu:$work/usr/lib/x86_64-linux-gnu/blas:$work/usr/lib/x86_64-linux-gnu/lapack"
for f in "$work"/etc/R/*; do ln -sf "$f" "$R_HOME/etc/$(basename "$f")"; done
cp "$R_HOME/etc/Renviron.ucf" "$work/etc/R/Renviron"
ln -sf "$work/etc/R/Renviron" "$R_HOME/etc/Renviron"
export R_SHARE_DIR="$work/usr/share/R/share" R_INCLUDE_DIR="$work/usr/share/R/include" R_DOC_DIR="$work/usr/share/doc/R"
sed -i "s|/usr/lib/R|$R_HOME|g;s|/usr/share/R|$work/usr/share/R|g" "$R_HOME/bin/R" "$work/etc/R/Makeconf"
base="$work/usr/lib/x86_64-linux-gnu"
ln -sf "$base/blas/libblas.so.3" "$base/libblas.so"
ln -sf "$base/lapack/liblapack.so.3" "$base/liblapack.so"
ln -sf "$base/libgfortran.so.5" "$base/libgfortran.so"
export LIBRARY_PATH="$base"
export PATH="$R_HOME/bin:$PATH"
curl -fsSL --retry 2 https://bioconductor.org/packages/3.24/bioc/src/contrib/limma_4.0.1.tar.gz -o "$work/limma.tar.gz"
R CMD INSTALL --library="$R_LIBS" "$work/limma.tar.gz"
R --vanilla --slave -e 'library(limma); print(packageVersion("limma"));'
uv venv --python 3.12 "$work/venv"
source "$work/venv/bin/activate"
uv pip install pbcheck==0.1.0 statsmodels==0.15.0 numpy==2.5.5 pandas==3.1.2 scipy==1.18.1 anndata==0.13.5
python -c 'from pbcheck import audit_design;from statsmodels.tools.tools import isestimable;print(audit_design,isestimable)'
if [[ "$#" -gt 0 ]]; then "$@"; fi
