# all of batch 3: every name as written, then those of say3.py as spoken; then judged and heard
cd /d/ace_step/atc_trial; export PYTHONIOENCODING=utf-8 OMP_NUM_THREADS=4; P=/d/ace_step/app/python_embeded/python.exe
for v in cities3 citiesfix3; do
  for i in 0 1 2; do $P voc_city4.py $v $i 3 14000 > $v.$i.log 2>&1 & done; wait
  tail -qn 1 $v.?.log | cut -c1-300
done
$P voc_rank.py cities3 > rank_cities3.log 2>&1; $P voc_rank.py citiesfix3 > rank_citiesfix3.log 2>&1; $P hear4.py cities3 citiesfix3 > hear4.log 2>&1
tail -qn 1 hear4.log; grep -h "^names" rank_cities*3.log
