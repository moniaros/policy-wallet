<?php
/** Build the reviewed public snapshot from the Market Desk distribution. No live account or credentials. */
declare(strict_types=1);
if (PHP_SAPI!=='cli' || $argc!==2) exit(1);
$root=realpath($argv[1]);
if (!$root || !is_file($root.'/resources/eaee-premiums-2026-09.csv')) throw new RuntimeException('Supply the Market Desk release directory.');
$temp=sys_get_temp_dir().'/public-series-'.bin2hex(random_bytes(6));
mkdir($temp,0700);putenv('REPORT_STORAGE='.$temp);putenv('REPORT_PUBLIC_ONLY=1');
require_once $root.'/src/research.php';
require_once $root.'/src/forecast.php';
try {
    baseData();
    [$edition]=currentSeries();
    if ($edition['digest']!==EAEE_SEED_DIGEST || $edition['last_month']!=='2026-09') throw new RuntimeException('Review the period and evidence before updating.');
    $market=forecastMarket($edition);
    $lines=[];
    foreach (['total'=>FC_TOTAL,'life'=>'Life sector','nonlife'=>'Non-life sector']+COMPETITION_CLASSES as $key=>$name) {
        $path=$market['paths'][$name];
        if (!$path || count($path['base'])!==12) throw new RuntimeException('Missing class or month.');
        $lines[(string)$key]=['prior'=>array_values($path['prior']),'current'=>array_slice($path['base'],0,9),'estimate'=>array_slice($path['base'],9)];
    }
    $ranks=[];$sources=competitorSources();
    foreach (competitorDataset() as $row) {
        $id=$row['source'];
        if (!in_array($id,['T1','T2','T3','T4','T5'],true) || !$row['rank'] || $row['rank']>10) continue;
        $ranks[$id]['url']=$sources[$id][3];
        $ranks[$id]['rows'][]=['name'=>$row['entity'],'rank'=>$row['rank'],'prior'=>$row['previous_eur'],'value'=>$row['current_eur'],'share'=>$row['share']];
    }
    foreach ($ranks as $table) if (array_column($table['rows'],'rank')!==range(1,10)) throw new RuntimeException('Check ranking coverage.');
    $payload=['survey'=>EAEE_SEED_SURVEY,'csv'=>EAEE_SEED_URL,'digest'=>EAEE_SEED_DIGEST,'through'=>$market['through'],'year'=>$market['year'],'lines'=>$lines,'ranks'=>$ranks];
    file_put_contents(__DIR__.'/../lib/intelligence/edition.json',json_encode($payload,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)."\n");
} finally {foreach(glob($temp.'/*') as $f) unlink($f);rmdir($temp);}
