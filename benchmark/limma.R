library(limma)
sourceRows <- read.delim(file.path(Sys.getenv("work"),"profiles.tsv"), stringsAsFactors=FALSE)
construct <- function(d) {
  paired <- d$paired[1]==1
  if(paired){
    x <- matrix(1,nrow(d),1)
  }else{
    blocks <- unique(d$batch)
    x <- cbind(outer(d$batch,blocks,"==")*1,d$side)
  }
  colnames(x) <- c(if(ncol(x)>1) paste0("B",seq_len(ncol(x)-1)),"condition")
  list(x=x, id=d$donor, candidates=which(d$candidate==1), correction=if(paired) nrow(x) else 0)
}
designs <- lapply(split(sourceRows,sourceRows$job),construct)
inspect <- function(d) {
  lost <- nonEstimable(d$x)
  ok <- !("condition" %in% lost)
  critical <- integer(0)
  if(ok) for(i in d$candidates){
    if(nrow(d$x)==1 || "condition" %in% nonEstimable(d$x[-i,,drop=FALSE])) critical <- c(critical,i)
  }
  list(rank=ncol(d$x)-length(lost)+d$correction,ok=ok,ids=d$id[critical])
}
for(i in 1:5) invisible(lapply(designs,inspect))
elapsed <- numeric(9)
for(i in 1:9){
  start <- proc.time()[3]
  results <- lapply(designs,inspect)
  elapsed[i] <- (proc.time()[3]-start)*1000
}
out <- vapply(results,function(r) paste(r$rank,as.integer(r$ok),paste(sort(r$ids),collapse=","),sep="|"),"")
writeLines(paste(names(out),out,sep="|"),file.path(Sys.getenv("work"),"limma.txt"))
writeLines(paste(elapsed,collapse=","),file.path(Sys.getenv("work"),"limma.ms"))
cat("R",R.version.string,"limma",as.character(packageVersion("limma")),"\n")
