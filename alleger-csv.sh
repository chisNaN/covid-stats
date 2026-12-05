#!/bin/bash
# Usage : ./alleger-csv.sh [entree.csv] [sortie.csv]
IN="${1:-owid-covid-data.csv}"
OUT="${2:-owid-covid-data-light.csv}"

awk -F',' -v OFS=',' '
NR==1 {
  for (i=1;i<=NF;i++) idx[$i]=i
  n=split("iso_code,location,date,population,total_cases,new_cases,total_deaths,new_deaths,people_fully_vaccinated,new_vaccinations", want, ",")
  nf=NF
}
NF!=nf { bad++; next }
{
  line=""
  for (j=1;j<=n;j++) line = line (j>1 ? OFS : "") $idx[want[j]]
  print line
}
END { if (bad) print bad " lignes ignorées (champs entre guillemets ?)" > "/dev/stderr" }
' "$IN" > "$OUT"

ls -lh "$IN" "$OUT"
wc -l "$IN" "$OUT"