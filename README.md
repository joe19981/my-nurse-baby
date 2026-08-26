# 我的護理師寶包 Frontend

護理師班內工作小助手的第一版互動前端。

## 線上版本

https://joe19981.github.io/my-nurse-baby/

## 啟動

可直接開啟 `index.html`，或在此目錄啟動任一靜態檔案伺服器：

```powershell
python -m http.server 4173
```

再瀏覽 `http://localhost:4173`。

## 已完成功能

- 每月班表輸入（固定白班 07:30–15:30）、今日排班判斷、倒數與完成進度
- 前一天的明日上班／放假提醒與瀏覽器通知
- 班內待辦新增、勾選、刪除與篩選
- ICU 病床工作區、每床時間軸與管路設備確認
- ICU 系統式交班草稿（Neuro、Airway、Circulation、I/O 等）
- 點滴滴速及輸注時間計算
- 響應式手機介面、深色模式
- LocalStorage 本機資料保存

> 此原型不提供臨床決策，計算與交班內容均需依醫囑及院內規範人工核對。
