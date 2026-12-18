# CASTORY v1.1
魚種を問わないモバイル向け釣果ノート。データはブラウザの端末内ストレージに保持し、JSONのバックアップ入出力・CSV出力に対応。公開サイトに個人の釣果データを送信しません。地図はLeaflet/OSM、航空写真はEsriの外部タイルを利用するため、地図閲覧時には各配信元へのリクエストが発生します。地図はオンライン利用を想定しています。

## ローカル確認
`python3 -m http.server 8000 --directory public` を実行し、http://localhost:8000/ を開く。

## Render Static Site
リポジトリを新設して main ブランチへソースを登録。Build Command: `true`、Publish Directory: `public`、Auto Deploy: Yes。
アカウント同期・AI分析・外部ルアーマスターは未実装。旧版には手を加えない。

## テスト
`node test-core.cjs` はデータ整形、保存、集計、インポート、CSVの検証。
`node test-smoke.cjs` はPlaywrightとChromiumがある環境でUIの操作確認（使用可能なChromiumのパスはCHROMIUM_PATHで指定）。

## 統合マップ（v1.1）
全国釣行マップの現行 HTML を CASTORY 内の同一オリジンに取り込み、水深・地点データは既存 Render データ配信を参照。元の地図サイトおよびデータ配信の変更は不要。出典と規制情報を維持。水色は釣り許可の保証ではない。
起動時に現在地を取得し、許可がない場合は全国表示。釣り場検索、マイ地点の任意色・名称・メモ、キャスト円初期 OFF と設定保持、釣果データとの連携。マイ地点も端末内保存し、JSONバックアップ対象に含める。
