# CASTORY v1.0
魚種を問わないモバイル向け釣果ノート。データはブラウザの端末内ストレージに保持し、JSONのバックアップ入出力・CSV出力に対応。公開サイトに個人の釣果データを送信しません。地図はLeaflet/OSM、航空写真はEsriの外部タイルを利用するため、地図閲覧時には各配信元へのリクエストが発生します。地図はオンライン利用を想定しています。

## ローカル確認
`python3 -m http.server 8000 --directory public` を実行し、http://localhost:8000/ を開く。

## Render Static Site
リポジトリを新設して main ブランチへソースを登録。Build Command: `true`、Publish Directory: `public`、Auto Deploy: Yes。
アカウント同期・AI分析・外部ルアーマスターは未実装。旧版には手を加えない。

## テスト
`node test-core.cjs` はデータ整形、保存、集計、インポート、CSVの検証。
`node test-smoke.cjs` はPlaywrightとChromiumがある環境でUIの操作確認（使用可能なChromiumのパスはCHROMIUM_PATHで指定）。
