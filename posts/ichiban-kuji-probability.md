---
title: 一番くじの確率の計算方法｜A賞〜D賞・ラストワン賞の当たる確率を解説
date: 2026-05-02
updated: 2026-12-14
category: 期待値
summary: 一番くじの確率はガチャと違い計算できます。1回あたりの確率の出し方に加え、「10回・20回・40回引いたらA賞が当たる確率」を早見表で紹介。D賞の確率やラストワン賞が確率で考えられない理由も解説します。
style: talk
author: くじのね運営
---

<p class="kj-lead">もう10回引いたのに、A賞が出ない。<br>次こそ当たるのか。<br>それとも、ここでやめておく？</p>

**僕は、一番くじの確率を「あと何回引けば何%か」で見るものだと考えます。**
次の1回の確率は、なかなか動きません。
動くのは、残りがかなり減ってから。
予算を決めるなら、回数で見るほうが早いんです。
式と早見表で、確かめてみます。

## 確率は、ガチャと違う

### ガチャの仕組み

ガチャは、引いたものがなくなりません。
何回目でも、1回の確率は同じ。
何回引いても当たらないことが、ありえます。

### 一番くじの仕組み

一番くじは、引いたくじが箱に戻らない。
目当てが残るかぎり、確率は上がっていきます。
最後まで引けば、必ず当たる。

ただし、先に誰かが引いていたら別です。
その賞は、もう出ません。
上がるのは、目当てが箱に残っているときだけ。

## 1回の確率は、終盤で上がる

では、どのくらい上がるのか。
A賞が2本の箱で、外れが続いたとします。

<figure class="kj-fig">
<div class="kj-fig__title">次の1回で、A賞が出る確率<span class="kj-fig__sub">残りの本数ごと</span></div>
<div class="kj-cols" role="img" aria-label="残り80本で2.5%、40本で5%、20本で10%、10本で20%、5本で40%">
<div class="kj-cols__c"><span class="kj-cols__v">2.5%</span><span class="kj-cols__bar" style="height:7px"></span></div>
<div class="kj-cols__c"><span class="kj-cols__v">5%</span><span class="kj-cols__bar" style="height:14px"></span></div>
<div class="kj-cols__c"><span class="kj-cols__v">10%</span><span class="kj-cols__bar" style="height:28px"></span></div>
<div class="kj-cols__c"><span class="kj-cols__v">20%</span><span class="kj-cols__bar kj-cols__bar--hi" style="height:55px"></span></div>
<div class="kj-cols__c"><span class="kj-cols__v">40%</span><span class="kj-cols__bar kj-cols__bar--hi" style="height:110px"></span></div>
</div>
<div class="kj-cols__axis" aria-hidden="true"><span>残り80本</span><span>40本</span><span>20本</span><span>10本</span><span>5本</span></div>
<div class="kj-fig__tag">大きく上がるのは、残りが少なくなってから</div>
<figcaption>仮に全80本で、A賞は2本。<br>A賞が出ないまま、残りが減ったときの確率です。</figcaption>
</figure>

半分まで引かれても、上がり方はゆるやか。
ぐっと上がるのは、残りが少なくなってからです。

冒頭の、10回外れた場面に戻ります。
外れを引くたびに、箱の外れは減っている。
次の1回の確率も、少しは上がりました。
ただ、残りが多いうちは、その差はわずかです。

それに店では、ほかの人も引いています。
目当ての賞が、もう出ているかもしれない。
見るのは、自分が何回外れたかではありません。
いまの残りの本数と、目当てが残っているか。

<p class="kj-aside">残りの確かめ方は、「<a href="/blog/ichiban-kuji-sell-out">一番くじはどのくらいで売り切れる？</a>」にまとめました。</p>

## A賞・D賞の当たる確率

D賞なら何%、という決まった数字はありません。
確率を決めるのは、賞の順位ではなく本数です。

<figure class="kj-fig">
<div class="kj-fig__title">その賞が、次の1回で出る確率</div>
<div class="kj-formula"><b>賞の残り ÷ 残りの総本数</b><small>順位ではなく、本数で決まる</small></div>
<div class="kj-formula__ex">残り40本で、A賞が1本なら<br><b>1 ÷ 40 ＝ 2.5%</b></div>
</figure>

正直に言うと、各賞の本数は僕にもわかりません。
公表されていないからです。
ただ、手がかりはあります。
1つの賞に、何種類の景品が入っているか。

<figure class="kj-fig kj-cmp--wide">
<div class="kj-fig__title">1つの賞に入っている景品の種類<span class="kj-fig__sub">平均</span></div>
<div class="kj-cmp__row" style="margin-top:8px"><span class="kj-cmp__name">A賞・B賞</span><span class="kj-cmp__bar" style="width:16.6%" role="img" aria-label="A賞とB賞は平均1.3種類"></span><span class="kj-cmp__val">1.3種類</span></div>
<div class="kj-cmp__row"><span class="kj-cmp__name">C賞・D賞</span><span class="kj-cmp__bar" style="width:30.4%" role="img" aria-label="C賞とD賞は平均2.3種類"></span><span class="kj-cmp__val">2.3種類</span></div>
<div class="kj-cmp__row"><span class="kj-cmp__name">E賞</span><span class="kj-cmp__bar" style="width:53.2%" role="img" aria-label="E賞は平均4.1種類"></span><span class="kj-cmp__val">4.1種類</span></div>
<div class="kj-cmp__row"><span class="kj-cmp__name">F賞から下</span><span class="kj-cmp__bar kj-cmp__bar--hi" style="width:100%" role="img" aria-label="F賞から下は平均7.6種類"></span><span class="kj-cmp__val">7.6種類</span></div>
<figcaption>2026年3〜11月に発売された168本。<br>1つの賞の中の、景品の種類を数えました。<br>くじのね調べ。</figcaption>
</figure>

下の賞ほど、景品の種類が多い。
種類が多いぶん、本数も多いと考えられます。
下の賞ほど当たりやすいのは、そのためです。

それでも、いちばん確かなのは店頭の数字。
残りがわかれば、そのまま計算できます。

<div class="kj-cta"><p>狙いの賞と、残りの本数を入れるだけです。</p><a href="/calc">期待値を計算する</a></div>

## 何回で当たる？確率の早見表

20回引けば、A賞は当たるのか。
知りたいのは、きっとこちらですよね。
何回かのうち、1回でも当たる確率です。

<figure class="kj-fig">
<div class="kj-fig__title">何回引けば、1回でも当たる？<span class="kj-fig__sub">仮に全80本</span></div>
<div class="kj-heat" role="img" aria-label="目当てが1本・2本・3本のとき、5回で6%・12%・18%、10回で13%・24%・33%、20回で25%・44%・58%、40回で50%・75%・88%、60回で75%・94%・99%">
<span class="kj-heat__h"></span><span class="kj-heat__h">目当て1本</span><span class="kj-heat__h">2本</span><span class="kj-heat__h">3本</span>
<span class="kj-heat__r">5回</span><span class="kj-heat__c" style="--a:.05">6%</span><span class="kj-heat__c" style="--a:.09">12%</span><span class="kj-heat__c" style="--a:.14">18%</span>
<span class="kj-heat__r">10回</span><span class="kj-heat__c" style="--a:.10">13%</span><span class="kj-heat__c" style="--a:.18">24%</span><span class="kj-heat__c" style="--a:.25">33%</span>
<span class="kj-heat__r">20回</span><span class="kj-heat__c" style="--a:.19">25%</span><span class="kj-heat__c" style="--a:.33">44%</span><span class="kj-heat__c" style="--a:.44">58%</span>
<span class="kj-heat__r">40回</span><span class="kj-heat__c" style="--a:.38">50%</span><span class="kj-heat__c" style="--a:.56">75%</span><span class="kj-heat__c" style="--a:.66">88%</span>
<span class="kj-heat__r">60回</span><span class="kj-heat__c" style="--a:.56">75%</span><span class="kj-heat__c" style="--a:.71">94%</span><span class="kj-heat__c" style="--a:.74">99%</span>
</div>
<figcaption>発売直後、目当ての賞が全部残っている箱から引いた場合です。<br>全80本は仮定です（総本数は公表されていません）。<br>残りがわかったら、80本を残りの本数に置きかえて計算できます。<br>式：1 −（n回すべて外れる確率）</figcaption>
</figure>

目当てが1本なら、引いた割合がそのまま確率。
半分の確率なら、全体の半分を引く。
本数が増えると、同じ回数でもぐっと上がります。
A賞かB賞のどちらでもいいなら、本数を足す。

ガチャとの差は、回数が増えるほど開きます。

<figure class="kj-fig">
<div class="kj-fig__title">一番くじとガチャ、1回でも当たる確率<span class="kj-fig__sub">引く回数 →</span></div>
<svg class="kj-line" viewBox="0 0 300 170" role="img" aria-label="仮に全80本で目当てが1本のとき、一番くじは引いた回数に比例して上がり、80回で100%。毎回1.25%のガチャは、80回で63%。">
<g stroke="#EEEAE5" stroke-width="1"><line x1="34" y1="14" x2="250" y2="14"/><line x1="34" y1="80" x2="250" y2="80"/></g>
<line x1="34" y1="146" x2="250" y2="146" stroke="#B5ACA4" stroke-width="1.5"/>
<text x="28" y="17" text-anchor="end">100%</text><text x="28" y="83" text-anchor="end">50%</text><text x="28" y="149" text-anchor="end">0</text>
<text x="34" y="162" text-anchor="middle">0</text><text x="88" y="162" text-anchor="middle">20</text><text x="142" y="162" text-anchor="middle">40</text><text x="196" y="162" text-anchor="middle">60</text><text x="250" y="162" text-anchor="middle">80回</text>
<polyline points="34,146 47.5,138 61,130.4 74.5,123.3 88,116.6 101.5,110.4 115,104.5 128.5,99 142,93.8 155.5,88.9 169,84.4 182.5,80.1 196,76.1 209.5,72.3 223,68.7 236.5,65.4 250,62.3" fill="none" stroke="#8A817A" stroke-width="2" stroke-linejoin="round"/>
<line x1="34" y1="146" x2="250" y2="14" stroke="#D4412C" stroke-width="2.5" stroke-linecap="round"/>
<circle cx="250" cy="14" r="3.5" fill="#D4412C"/><circle cx="250" cy="62.3" r="3.5" fill="#8A817A"/>
<text x="257" y="18" class="kj-line__lab" style="fill:#B8331F">100%</text><text x="257" y="66" class="kj-line__lab" style="fill:#44403C">63%</text>
<text x="124" y="76" text-anchor="end" class="kj-line__lab" style="fill:#B8331F">一番くじ</text><text x="200" y="98" text-anchor="middle" class="kj-line__lab" style="fill:#6B6460">ガチャ</text>
</svg>
<div class="kj-fig__legend"><span><span class="kj-sw kj-sw--me"></span>一番くじ（仮に全80本、目当て1本）</span><span><span class="kj-sw kj-sw--other"></span>ガチャ（毎回1.25%）</span></div>
</figure>

ガチャだと、同じ回数でも外れ続ける人が残る。
くじが減っていく一番くじとは、ここが違います。

もう1つ、まぎらわしいのが「平均の回数」。
半分の人が当たる回数より、少し多めに出ます。
早く当たる人と、かなりかかる人がいるからです。
予算を決めるなら、両方を見てください。

<p class="kj-aside">平均の回数は「<a href="/blog/ichiban-kuji-how-many">何回引けば当たる？</a>」、予算の決め方は「<a href="/blog/kitaichi-toha">期待値とは？</a>」に書いています。</p>

## ラストワン賞に、確率はない

「残り10本なら、確率は10%」。
そんな説明を見かけますが、これは間違い。
最後の1本を引いた人が、もらう賞だからです。

残りがあるうちは、1回引いてももらえない。
確実に取るなら、残りを全部引くこと。
かかる費用は、引く前に決まっています。

<figure class="kj-fig">
<div class="kj-fig__title">ラストワン賞を確実に取る費用</div>
<div class="kj-formula"><b>残りの本数 × 1回の値段</b><small>残りを全部引けば、必ずもらえる</small></div>
<div class="kj-formula__ex">残り10本・1回850円なら<br><b>8,500円</b></div>
</figure>

<p class="kj-aside">取り方の手順は、「<a href="/blog/ichiban-kuji-last-one">ラストワン賞の狙い方</a>」へ。</p>

## よくある疑問

### Q. 一番くじの確率はどうやって計算しますか？
その賞の残りの本数を、残りの総本数で割ります。
何回か引くなら、1回でも当たる確率で見る。
目当てが1本なら、引いた回数÷総本数です。

### Q. 20回引いたらA賞が当たる確率は？
A賞が1本、全部で80本なら25%です。
2本なら約44%、3本なら約58%。
80本は仮定です。
店頭の残りで計算し直すのが確実。

### Q. D賞やE賞は確率が高いですか？
下の賞ほど、景品の種類が多い。
本数も多く、当たりやすいと考えられます。
ただ、決まった数字は公表されていません。

### Q. 引くたびに確率が上がるのはなぜですか？
引いたくじを、箱に戻さないからです。
目当てが残っているあいだは、総本数だけが減る。
そのぶん、1回の確率が上がります。
