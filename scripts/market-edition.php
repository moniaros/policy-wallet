<?php
/** Build the reviewed public snapshot from the Market Desk distribution. No live account or credentials. */
declare(strict_types=1);
if (PHP_SAPI!=='cli' || $argc!==2) exit(1);
$root=realpath($argv[1]);
if (!$root || !is_file($root.'/resources/eaee-premiums-2026-09.csv')) throw new RuntimeException('Supply the Market Desk release directory.');
$temp=sys_get_temp_dir().'/public-series-'.bin2hex(random_bytes(6));
mkdir($temp,0700);putenv('REPORT_STORAGE='.$temp);putenv('REPORT_PUBLIC_ONLY=1');
require_once $root.'/src/research.php';
require_once $root.'/src/peer-outlook.php';
try {
    baseData();
    [$edition]=currentSeries();
    if ($edition['digest']!==EAEE_SEED_DIGEST || $edition['last_month']!=='2026-09') throw new RuntimeException('Review the period and evidence before updating.');
    $market=forecastMarket($edition);
    $lines=$peers=[];
    $audit=forecastArchiveChecks();
    $catalogue=forecastCatalogue();
    foreach ($catalogue['entities'] as $key=>$entity) foreach ($entity['aliases'] as $alias) $identities[$alias]=$key;
    foreach (peerOutlookPools($catalogue,$market['year']) as $line=>$pool) {
        foreach ($pool as $peer) $peers[$line][$peer['reportedAs']]=$peer;
    }
    foreach (['total'=>FC_TOTAL,'life'=>'Life sector','nonlife'=>'Non-life sector']+COMPETITION_CLASSES as $key=>$name) {
        $path=$market['paths'][$name];
        if (!$path || count($path['base'])!==12) throw new RuntimeException('Missing class or month.');
        $lines[(string)$key]=['prior'=>array_values($path['prior']),'current'=>array_slice($path['base'],0,9),'estimate'=>array_slice($path['base'],9),
            'checks'=>forecastDiagnostics($path['tests']),'archive'=>array_diff_key($audit[$name],['sources'=>true])];
    }
    $ranks=[];$sources=competitorSources();
    $size=['T1'=>32,'T2'=>10,'T3'=>10,'T4'=>10,'T5'=>10];
    foreach (nonlifeSurvey() as $n=>$meta) $size['25N'.$n]=$meta['count'];
    foreach (competitorDataset() as $row) {
        $id=$row['source'];
        if (!isset($size[$id])) continue;
        if (!$row['rank'] || $row['share']===null || $row['current_eur']===null) throw new RuntimeException("Incomplete rank $id");
        $ranks[$id]['url']=$sources[$id][3];
        $meta=str_starts_with($id,'25N')?nonlifeSurvey()[substr($id,3)]:null;
        $ranks[$id]['pace']=$meta?$meta['current']/$meta['prior']-1:null;
        $p=$peers[$row['line']][$row['entity']]??null;
        if ($row['previous_eur']<=0) $p=null;
        if ($p && abs($p['prior']-$row['current_eur'])>.01) throw new RuntimeException('Annual basis mismatch.');
        $ranks[$id]['rows'][]=['name'=>$row['entity'],'identity'=>$identities[$row['entity']]??throw new RuntimeException('Identity unavailable'),
            'bp'=>$meta && $row['previous_eur']!==null?1e6*($row['current_eur']/$meta['current']-$row['previous_eur']/$meta['prior']):null,
            'rank'=>$row['rank'],'prior'=>$row['previous_eur'],'value'=>$row['current_eur'],'share'=>$row['share'],
            'outlook'=>$p['value']??null,'checks'=>count($p['backtest']??[]),'trend'=>($p['kind']??'')==='Damped trend',
            'wape'=>$p['annualWape']??null,'sources'=>array_values(array_unique(array_column($p['sources']??[],3)))];
    }
    foreach ($size as $id=>$count) if (array_column($ranks[$id]['rows']??[],'rank')!==range(1,$count)) throw new RuntimeException("Check ranking coverage $id.");
    $payload=['vintages'=>array_column($audit[FC_TOTAL]['sources'],3),'survey'=>EAEE_SEED_SURVEY,'csv'=>EAEE_SEED_URL,'digest'=>EAEE_SEED_DIGEST,'through'=>$market['through'],'year'=>$market['year'],'lines'=>$lines,'ranks'=>$ranks];
    file_put_contents(__DIR__.'/../lib/intelligence/edition.json',json_encode($payload,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)."\n");
} finally {foreach(glob($temp.'/*') as $f) unlink($f);rmdir($temp);}
