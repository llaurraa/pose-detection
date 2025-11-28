/* 模型路徑設定 */
// 指定 Teachable Machine 匯出的模型資料夾位置
const MODEL_URL = "./model/";

/* 姿態類別定義 */
// 定義六種運動姿態（不包含 "none" 類別）
const POSE_CLASSES = [
  "站姿側屈向左",
  "站姿側屈向右",
  "弓箭步",
  "哥薩克深蹲",
  "手臂繞圈",
  "站立單腿抱膝伸展"
];

/* 全域變數 */
let model;          // 儲存載入的 AI 模型
let webcam;         // 攝影機物件
let ctx;            // Canvas 2D 繪圖環境
let maxPredictions;  // 模型可辨識的類別總數
let isRunning = false;  // 追蹤辨識是否正在執行

/* DOM 元素快取 */
const loadBtn = document.getElementById('loadBtn');      // 載入模型按鈕
const startBtn = document.getElementById('startBtn');    // 啟動按鈕
const stopBtn = document.getElementById('stopBtn');      // 停止按鈕
const modelName = document.getElementById('modelName');  // 模型名稱顯示
const status = document.getElementById('status');        // 狀態文字
const canvas = document.getElementById('webcam-canvas'); // 繪圖畫布
const listContainer = document.getElementById('list');   // 結果列表容器

// 初始化辨識結果列表
function initList() {
  // 清空容器（防止重複生成）
  listContainer.innerHTML = '';
  
  // 為每個姿態類別建立一個顯示項目
  POSE_CLASSES.forEach((label, index) => {
    // 建立容器元素
    const item = document.createElement('div');
    item.className = 'prediction-item';
    
    // 使用模板字串建立 HTML 結構
    item.innerHTML = `
      <div class="prediction-label">${label}</div>
      <div class="prediction-bar-container">
        <!-- 進度條，初始寬度為 0% -->
        <div class="prediction-bar" id="bar-${index}" style="width: 0%">0%</div>
      </div>
    `;
    
    // 加入到列表容器中
    listContainer.appendChild(item);
  });
}

/* 從指定路徑載入 Teachable Machine 模型 */
async function loadModel() {
  // === 步驟 1: 更新 UI 為載入中狀態 ===
  modelName.textContent = '正在載入模型...';
  status.textContent = '載入中...';
  loadBtn.disabled = true;  // 禁用按鈕防止重複點擊

  try {
    // === 步驟 2: 組合模型檔案路徑 ===
    const modelJSON = MODEL_URL + "model.json";
    const metadataJSON = MODEL_URL + "metadata.json";
    
    // === 步驟 3: 非同步載入模型（使用 await 等待完成）===
    model = await tmPose.load(modelJSON, metadataJSON);
    maxPredictions = model.getTotalClasses();  // 取得類別數量
    
    // === 步驟 4: 載入成功，更新 UI ===
    modelName.textContent = '✓ 模型已載入';
    status.textContent = '就緒';
    startBtn.disabled = false;  // 啟用「開始」按鈕
    
    // === 步驟 5: 初始化辨識結果列表 ===
    initList();
    
    console.log('模型載入成功，類別數量：', maxPredictions);
    
  } catch (error) {
    // === 錯誤處理 ===
    console.error("載入錯誤:", error);
    modelName.textContent = '✗ 載入失敗';
    status.textContent = error.message;
    loadBtn.disabled = false;  // 重新啟用按鈕讓使用者可以再試
  }
}

/* 啟動攝影機並開始辨識循環 */
async function startWebcam() {
  status.textContent = '啟動攝影機...';
  startBtn.disabled = true;

  try {
    // === 步驟 1: 設定攝影機參數 ===
    const size = 640;         // 攝影機解析度（正方形）
    const flip = true;        // true = 鏡像翻轉（自拍模式）
    
    // === 步驟 2: 取得 Canvas 父容器尺寸 ===
    const container = canvas.parentElement;
    const width = container.clientWidth;   // 容器寬度
    const height = container.clientHeight; // 容器高度
    
    // === 步驟 3: 設定 Canvas 尺寸 ===
    canvas.width = width;
    canvas.height = height;
    ctx = canvas.getContext("2d");  // 取得 2D 繪圖環境
    
    // === 步驟 4: 繪製載入提示（避免黑畫面）===
    ctx.fillStyle = '#2c2c2c';  // 深灰色背景
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.fillStyle = '#a0d8ef';  // 淡藍色文字
    ctx.font = '24px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('正在啟動攝影機...', canvas.width / 2, canvas.height / 2);
    
    console.log('Canvas 尺寸:', width, 'x', height);
    
    // === 步驟 5: 初始化 Teachable Machine Webcam ===
    webcam = new tmPose.Webcam(size, size, flip);
    await webcam.setup();  // 請求攝影機權限並初始化
    await webcam.play();   // 開始串流
    
    // === 步驟 6: 等待攝影機完全準備好 ===
    await new Promise(resolve => setTimeout(resolve, 500));
    
    console.log('Webcam 尺寸:', webcam.canvas.width, 'x', webcam.canvas.height);
    
    // === 步驟 7: 更新狀態並啟動辨識循環 ===
    isRunning = true;
    status.textContent = '辨識中...';
    stopBtn.disabled = false;
    startBtn.disabled = true;
    loadBtn.disabled = true;
    
    // 啟動動畫循環（每一幀都會呼叫 loop 函數）
    window.requestAnimationFrame(loop);
    
  } catch (error) {
    // === 錯誤處理（例如：使用者拒絕攝影機權限）===
    console.error("攝影機錯誤:", error);
    status.textContent = '攝影機啟動失敗: ' + error.message;
    startBtn.disabled = false;
  }
}

/* 停止辨識並重置 UI */
function stopWebcam() {
  // === 步驟 1: 停止辨識循環 ===
  isRunning = false;  // 這會讓 loop() 函數停止執行
  
  // === 步驟 2: 停止攝影機串流 ===
  if (webcam) {
    webcam.stop();  // 關閉攝影機
  }
  
  // === 步驟 3: 清空 Canvas ===
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  
  // === 步驟 4: 重置 UI 狀態 ===
  status.textContent = '已停止';
  startBtn.disabled = false;
  stopBtn.disabled = true;
  loadBtn.disabled = false;
  
  // === 步驟 5: 重置所有進度條 ===
  const items = document.querySelectorAll('.prediction-item');
  items.forEach(item => item.classList.remove('active'));  // 移除高亮
  
  for (let i = 0; i < POSE_CLASSES.length; i++) {
    const bar = document.getElementById(`bar-${i}`);
    if (bar) {
      bar.style.width = '0%';
      bar.textContent = '0%';
    }
  }
}

/* 持續更新攝影機畫面並進行預測 */
async function loop() {
  // === 檢查是否應該繼續執行 ===
  if (!isRunning) return;  // 如果已停止，退出循環
  
  try {
    // 更新攝影機畫面
    webcam.update();  // 從攝影機取得最新一幀
    
    // 執行姿態預測
    await predict();  // 辨識姿態並更新 UI
    
  } catch (error) {
    console.error('循環錯誤:', error);
  }
  
  // 遞迴呼叫自己，創造循環
  window.requestAnimationFrame(loop);
}

/* 執行 AI 預測並繪製骨架 */
async function predict() {
  try {
    // === 步驟 1: 執行姿態辨識 ===
    const { pose, posenetOutput } = await model.estimatePose(webcam.canvas);
    // pose: 骨架關鍵點資料
    // posenetOutput: 姿態特徵向量（給模型使用）
    
    const prediction = await model.predict(posenetOutput);
    // prediction: 每個類別的機率陣列

    // === 步驟 2: 清空畫布 ===
    ctx.fillStyle = '#2c2c2c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // === 步驟 3: 計算攝影機畫面在 Canvas 上的位置 ===
    // 目標：讓攝影機畫面填滿整個 Canvas，保持比例不變形
    const canvasAspect = canvas.width / canvas.height;
    const webcamAspect = webcam.canvas.width / webcam.canvas.height;
    
    let drawWidth, drawHeight, offsetX, offsetY;
    
    if (canvasAspect > webcamAspect) {
      // Canvas 比較寬 → 以寬度為準
      drawWidth = canvas.width;
      drawHeight = canvas.width / webcamAspect;
      offsetX = 0;
      offsetY = (canvas.height - drawHeight) / 2;  // 垂直置中
    } else {
      // Canvas 比較高 → 以高度為準
      drawHeight = canvas.height;
      drawWidth = canvas.height * webcamAspect;
      offsetX = (canvas.width - drawWidth) / 2;  // 水平置中
      offsetY = 0;
    }
    
    // === 步驟 4: 繪製攝影機畫面 ===
    ctx.drawImage(
      webcam.canvas,                          // 來源
      offsetX, offsetY, drawWidth, drawHeight // 目標位置和尺寸
    );
    
    // === 步驟 5: 計算骨架縮放比例 ===
    const scale = drawWidth / webcam.canvas.width;
    
    // === 步驟 6: 繪製骨架和關鍵點 ===
    if (pose) {
      drawPose(pose, scale, offsetX, offsetY);
    }

    // === 步驟 7: 更新預測結果（排除 none 類別）===
    let maxProb = 0;      // 追蹤最高機率
    let maxIndex = -1;    // 追蹤最高機率的索引
    let validIndex = 0;   // 有效姿態的索引（排除 none）
    
    for (let i = 0; i < prediction.length; i++) {
      const probability = prediction[i].probability;
      const className = prediction[i].className.toLowerCase();
      
      // 跳過 "none" 類別
      if (className === 'none') continue;
      
      // 找出最高機率的姿態
      if (probability > maxProb) {
        maxProb = probability;
        maxIndex = validIndex;
      }
      
      // === 步驟 8: 更新進度條 ===
      const bar = document.getElementById(`bar-${validIndex}`);
      if (bar) {
        const percentage = Math.round(probability * 100);  // 轉為百分比
        bar.style.width = percentage + '%';
        bar.textContent = percentage + '%';
      }
      
      validIndex++;
    }
    
    // === 步驟 9: 高亮最高機率的姿態（需超過 50%）===
    const items = document.querySelectorAll('.prediction-item');
    items.forEach((item, index) => {
      if (index === maxIndex && maxProb > 0.5) {
        item.classList.add('active');     // 加上 active 類別（藍色背景）
      } else {
        item.classList.remove('active');  // 移除 active 類別
      }
    });
    
  } catch (error) {
    console.error('預測錯誤:', error);
  }
}

/* 在 Canvas 上繪製人體骨架 */
function drawPose(pose, scale, offsetX, offsetY) {
  if (pose.keypoints) {
    
    // ===== 部分 A: 繪製關鍵點（身體各部位的圓點）=====
    for (let i = 0; i < pose.keypoints.length; i++) {
      const keypoint = pose.keypoints[i];
      
      // 只繪製信心度 > 0.2 的關鍵點（避免雜訊）
      if (keypoint.score > 0.2) {
        // 將 webcam 座標轉換為 canvas 座標
        const x = keypoint.position.x * scale + offsetX;
        const y = keypoint.position.y * scale + offsetY;
        
        // 繪製圓形
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, 2 * Math.PI);  // 半徑 8px 的圓
        ctx.fillStyle = "#a0d8ef";         // 淡藍色填充
        ctx.fill();
        ctx.strokeStyle = "#2c5f7a";       // 深藍色邊框
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // ===== 部分 B: 繪製骨架連線 =====
    // 定義身體各部位的連接關係（骨架）
    const skeleton = [
      [5, 6],   // 左肩 - 右肩
      [5, 7],   // 左肩 - 左手肘
      [7, 9],   // 左手肘 - 左手腕
      [6, 8],   // 右肩 - 右手肘
      [8, 10],  // 右手肘 - 右手腕
      [5, 11],  // 左肩 - 左髖
      [6, 12],  // 右肩 - 右髖
      [11, 12], // 左髖 - 右髖
      [11, 13], // 左髖 - 左膝
      [13, 15], // 左膝 - 左腳踝
      [12, 14], // 右髖 - 右膝
      [14, 16]  // 右膝 - 右腳踝
    ];

    ctx.strokeStyle = "#2c5f7a";  // 深藍色線條
    ctx.lineWidth = 3;

    // 遍歷每條連線
    skeleton.forEach(([i, j]) => {
      const kp1 = pose.keypoints[i];  // 起點
      const kp2 = pose.keypoints[j];  // 終點
      
      // 只在兩個點都可信時才繪製
      if (kp1.score > 0.2 && kp2.score > 0.2) {
        // 轉換座標
        const x1 = kp1.position.x * scale + offsetX;
        const y1 = kp1.position.y * scale + offsetY;
        const x2 = kp2.position.x * scale + offsetX;
        const y2 = kp2.position.y * scale + offsetY;
        
        // 繪製線條
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    });
  }
}

/* 綁定按鈕事件 */
loadBtn.addEventListener('click', loadModel);      // 載入模型
startBtn.addEventListener('click', startWebcam);   // 啟動攝影機
stopBtn.addEventListener('click', stopWebcam);     // 停止辨識