// くじの種類の名前（other_kuji.brand）。Supabase のクライアントを読まずに使えるよう、otherKuji.ts から分けた（2026-12-30）。
// 毎晩の相場の取得（app/lib/updatePrices.ts）を GitHub Actions から tsx で動かすとき、
// otherKuji.ts を読むとサイト用のクライアント（app/lib/supabase.ts）が作られ、環境変数が無くて落ちるため。
export const HAPPY_BRAND = 'happy'
