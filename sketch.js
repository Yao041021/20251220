// 星星背景 + 測驗系統（選擇題 + 連連看）
let shapes = [];
let numShapes = 200;

let cnv; // canvas reference
let customCursorEl; // DOM element for custom cursor (👆)

// 紀錄功能相關
let recordBtnEl;
let quizRecords = []; // [{type: '選擇題', question: '...', score: 1}, ...]

// State: 'waiting' | 'modeSelect' | 'quiz' | 'matching' | 'result'
let state = 'waiting'; // 新增狀態: 'sentenceScramble'
let quizMode = null; // 'multiChoice' | 'matching'

// 選擇題相關
let questionsTable, csvLines;
let questions = [];
let currentQ = 0;
let score = 0;
let optionRects = [];
let selectedOptionIndex = null; // 追蹤被選取的選項
let resultPercent = 0;

// 連連看相關
let matchingTable, matchingLines;
let matchingPairs = []; // [{chinese, japanese}, ...]
let matchingScore = 0;
let selectedTopIndex = null; // 被點擊的上方選項 index
let topBoxes = []; // 上方框位置資訊
let bottomBoxes = []; // 下方框位置資訊
let userConnections = []; // [{topIdx, bottomIdx}, ...]
let lineStartX = null, lineStartY = null; // 直線起始位置
let bottomOrder = []; // 隨機化的底部索引對應

let topOrder = []; // 新增：隨機化的頂部索引對應
// 句子重組相關
let sentencesTable, sentencesLines;
let sentences = []; // [{chinese_hint, japanese_words:[]}, ...]
let currentSentenceIdx = 0;
let sentenceScore = 0;
let draggableWords = []; // 可拖曳的單詞物件
let targetSlots = []; // 放置單詞的目標格子
let draggingWord = null; // 正在被拖曳的單詞
let dragOffsetX, dragOffsetY;

// 共用
let particles = [];
let confirmButton = { x: 0, y: 0, w: 0, h: 0, visible: false };

function preload() {
  // 載入 CSV（放在專案根目錄）
  questionsTable = loadTable('questions.csv', 'csv', 'header');
  // 另外也用 loadStrings 讀取原始行，以便檢查或在必要時回退解析
  csvLines = loadStrings('questions.csv');
  
  matchingTable = loadTable('matching.csv', 'csv', 'header');
  matchingLines = loadStrings('matching.csv');

  sentencesTable = loadTable('sentences.csv', 'csv', 'header');
  sentencesLines = loadStrings('sentences.csv');
}

function setup() {
  cnv = createCanvas(windowWidth, windowHeight);
  textAlign(CENTER, CENTER);
  textSize(48);
  textFont('Noto Sans JP');
  noFill();

  // 隱藏 p5 的預設游標（備援）
  noCursor();

  // 取得自訂游標 DOM 元素
  customCursorEl = document.getElementById('customCursor');
  if (customCursorEl) {
    // 在一開始就顯示，使用者要求「一開始選擇測驗時就覆蓋鼠標」
    customCursorEl.style.display = 'block';
  }

  // parse questions
  if (questionsTable) {
    for (let r = 0; r < questionsTable.getRowCount(); r++) {
      let row = questionsTable.getRow(r);
      questions.push({
        question: row.get('question'),
        options: [row.get('optionA'), row.get('optionB'), row.get('optionC'), row.get('optionD')],
        correct: row.get('correct')
      });
    }
  }

  // 如果 loadTable 讀到的數量少於 csv 文字檔的行數（扣掉 header），以文字檔回退解析。
  if (csvLines && questions.length < max(0, csvLines.length - 1)) {
    questions = [];
    for (let i = 1; i < csvLines.length; i++) {
      let line = csvLines[i].trim();
      if (line === '') continue;
      // 簡單以逗號拆分（若題目或選項中有逗號請改用正確的 CSV 格式或 quote），期望格式為 6 欄
      let parts = line.split(',');
      // 若欄位超過 6，合併前面欄位為 question
      if (parts.length >= 6) {
        let questionText = parts.slice(0, parts.length - 5 + 1).slice(0,1).join(',');
        // 這裡我們假定沒有逗號會出現在 question 中（簡單處理）
        // 直接取最後 5 個元素為 optionsA-D 和 correct
        let last = parts.slice(parts.length - 5);
        questions.push({
          question: parts[0],
          options: [last[0], last[1], last[2], last[3]],
          correct: last[4]
        });
      }
    }
  }

  for (let i = 0; i < numShapes; i++) shapes.push(new SkyShape());

  // overlay start handler (DOM element exists in index.html)
  const titleOverlayEl = document.getElementById('titleOverlay');
  if (titleOverlayEl) {
    titleOverlayEl.addEventListener('click', () => {
      showModeSelect();
    });
  }
  
  // mode select button handlers
  const btnMulti = document.getElementById('modeMultiChoice');
  if (btnMulti) {
    btnMulti.addEventListener('click', (e) => {
      e.stopPropagation(); // 阻止事件冒泡到 modeOverlay
      startMultiChoiceQuiz();
    });
  }

  const btnMatch = document.getElementById('modeMatching');
  if (btnMatch) {
    btnMatch.addEventListener('click', (e) => {
      e.stopPropagation();
      startMatchingQuiz();
    });
  }

  const btnScramble = document.getElementById('modeSentenceScramble');
  if (btnScramble) {
    btnScramble.addEventListener('click', (e) => {
      e.stopPropagation();
      startSentenceScrambleQuiz();
    });
  }

  // 紀錄按鈕與視窗事件處理
  recordBtnEl = document.getElementById('recordBtn');
  const recordOverlayEl = document.getElementById('recordOverlay');

  if (recordBtnEl && recordOverlayEl) {
    // 點擊紀錄按鈕，顯示彈出視窗
    recordBtnEl.addEventListener('click', (e) => {
      e.stopPropagation(); // 阻止事件冒泡到父層的 titleOverlay
      updateRecordBox(); // 更新內容
      recordOverlayEl.style.display = 'flex';
    });

    // 點擊彈出視窗的背景，關閉視窗
    recordOverlayEl.addEventListener('click', (e) => {
      // 確保是點擊在黑色背景上，而不是內容框上
      if (e.target === recordOverlayEl) {
        recordOverlayEl.style.display = 'none';
      }
    });
  }

  // 影片資源按鈕與視窗事件處理
  const videoBtnEl = document.getElementById('videoBtn');
  const videoOverlayEl = document.getElementById('videoOverlay');
  const videoIframes = videoOverlayEl.querySelectorAll('iframe');
  const originalVideoSrcs = [];
  videoIframes.forEach(iframe => originalVideoSrcs.push(iframe.src));

  if (videoBtnEl && videoOverlayEl) {
    videoBtnEl.addEventListener('click', (e) => {
      e.stopPropagation(); // 阻止事件冒泡到父層的 titleOverlay
      videoOverlayEl.style.display = 'flex';
    });

    // 點擊影片視窗的背景，關閉視窗並停止所有影片
    videoOverlayEl.addEventListener('click', () => {
      videoOverlayEl.style.display = 'none';
      // 遍歷所有 iframe 並重設它們的 src 來停止播放
      videoIframes.forEach((iframe, index) => {
        iframe.src = ''; // 清空 src
        iframe.src = originalVideoSrcs[index]; // 重新賦值
      });
    });
  }


  // parse matching pairs
  if (matchingTable) {
    for (let r = 0; r < matchingTable.getRowCount(); r++) {
      let row = matchingTable.getRow(r);
      matchingPairs.push({
        chinese: row.get('chinese'),
        japanese: row.get('japanese')
      });
    }
  }

  // fallback parse for matching
  if (matchingLines && matchingPairs.length < max(0, matchingLines.length - 1)) {
    matchingPairs = [];
    for (let i = 1; i < matchingLines.length; i++) {
      let line = matchingLines[i].trim();
      if (line === '') continue;
      let parts = line.split(',');
      if (parts.length >= 2) {
        matchingPairs.push({
          chinese: parts[0],
          japanese: parts[1]
        });
      }
    }
  }

  // parse sentences
  if (sentencesTable) {
    for (let r = 0; r < sentencesTable.getRowCount(); r++) {
      let row = sentencesTable.getRow(r);
      let sentence = row.get('japanese_sentence');
      if (sentence) {
        sentences.push({
          chinese_hint: row.get('chinese_hint'),
          japanese_words: sentence.split('/'),
        });
      }
    }
  }
  // Fallback for sentences (可以視需求加入，此處為簡化省略)
}

function checkAnswerAndNextSentence() {
    // 檢查答案的邏輯將在 mouseReleased 中處理
    // 此處僅為示意，實際會在完成拖曳後觸發
}

// 小工具：Fisher-Yates shuffle
function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    let j = floor(random(i + 1));
    let tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

function checkAnswerAndNextSentence(isFinalCheck = false) {
    let userAnswer = targetSlots.map(slot => slot.word.text).join('');
    let correctAnswer = sentences[currentSentenceIdx].japanese_words.join('');
    let isCorrect = (userAnswer === correctAnswer);
    if (isCorrect) {
        sentenceScore++;
    }

    // 新增紀錄
    quizRecords.push({
      type: '句子重組',
      question: `提示：${sentences[currentSentenceIdx].chinese_hint}`,
      details: `您的答案：${userAnswer}`,
      score: isCorrect ? 1 : 0,
      isCorrect: isCorrect
    });
    if (!isFinalCheck) setTimeout(() => loadSentence(currentSentenceIdx + 1), 1000);
}

function draw() {
  background(8, 10, 35);

  // translate center for starfield effect
  translate(width / 2, height / 2);
  for (let s of shapes) {
    s.update();
    s.show();
  }
  resetMatrix();

  if (state === 'quiz') {
    drawQuestionUI();
  } else if (state === 'matching') {
    drawMatchingUI();
  } else if (state === 'sentenceScramble') {
    drawSentenceScrambleUI();
  } else if (state === 'result') {
    drawResult();
  }

  // 同步 DOM 自訂游標位置（若元素存在）
  // 使用 canvas 的 boundingClientRect 來轉換 p5 的 mouseX/mouseY 到視窗座標
  if (customCursorEl && cnv && cnv.elt) {
    let rect = cnv.elt.getBoundingClientRect();
    // 當 mouseX 或 mouseY 為 undefined（例如移出視窗）時，保護性處理
    let mx = (typeof mouseX === 'number') ? mouseX : 0;
    let my = (typeof mouseY === 'number') ? mouseY : 0;
    customCursorEl.style.left = (rect.left + mx) + 'px';
    customCursorEl.style.top = (rect.top + my) + 'px';

    // 顯示時機：一開始的等待與模式選擇時務必顯示（符合使用者要求）
    if (state === 'waiting' || state === 'modeSelect') {
      customCursorEl.style.display = 'block';
      customCursorEl.style.fontSize = '36px';
    } else {
      // 其它狀態也可顯示，若要隱藏可改成 'none'
      customCursorEl.style.display = 'block';
      customCursorEl.style.fontSize = '28px';
    }
  }
}

function startQuiz() {
  // hide overlay DOM
  let ov = document.getElementById('titleOverlay');
  if (ov) ov.style.display = 'none';
  state = 'quiz';
  currentQ = 0;
  score = 0;
}

function showModeSelect() {
  let titleOv = document.getElementById('titleOverlay');
  let modeOv = document.getElementById('modeOverlay');
  if (titleOv) titleOv.style.display = 'none';
  if (modeOv) modeOv.style.display = 'flex';
  state = 'modeSelect';
}

function startMultiChoiceQuiz() {
  let modeOv = document.getElementById('modeOverlay');
  if (modeOv) modeOv.style.display = 'none';
  
  quizMode = 'multiChoice';
  // 每次開始都打亂題目順序以及每題的選項
  if (questions && questions.length > 0) {
    shuffleArray(questions);
    for (let q of questions) {
      if (q.options && q.options.length > 0) shuffleArray(q.options);
    }
  }
  state = 'quiz';
  currentQ = 0;
  score = 0;
  selectedOptionIndex = null;
}

function startMatchingQuiz() {
  let modeOv = document.getElementById('modeOverlay');
  if (modeOv) modeOv.style.display = 'none';
  
  quizMode = 'matching';
  state = 'matching';
  matchingScore = 0;
  selectedTopIndex = null;
  userConnections = [];
  lineStartX = null;
  lineStartY = null;
  // 每次開始都打亂頂部（中文）和底部（日文）的顯示順序
  topOrder = [];
  bottomOrder = [];
  for (let i = 0; i < matchingPairs.length; i++) {
    topOrder.push(i);
    bottomOrder.push(i);
  }
  shuffleArray(topOrder);
  shuffleArray(bottomOrder); 
}

function startSentenceScrambleQuiz() {
  let modeOv = document.getElementById('modeOverlay');
  if (modeOv) modeOv.style.display = 'none';

  quizMode = 'sentenceScramble';
  state = 'sentenceScramble';
  sentenceScore = 0;
  currentSentenceIdx = 0;
  shuffleArray(sentences);
  loadSentence(0);
}

function loadSentence(index) {
  if (index >= sentences.length) {
    // 所有題目結束
    resultPercent = round((sentenceScore / sentences.length) * 100);
    state = 'result';
    prepareResultParticles();
    return;
  }

  currentSentenceIdx = index;
  let current = sentences[index];
  let words = [...current.japanese_words]; // 複製一份來打亂
  shuffleArray(words);

  draggableWords = [];
  targetSlots = [];
  draggingWord = null;

  let totalWidth = words.length * 160; // 每個詞的寬度估算
  let startX = width / 2 - totalWidth / 2;

  for (let i = 0; i < words.length; i++) {
    // 建立可拖曳的單詞物件
    let wordObj = { text: words[i], x: startX + i * 160, y: height - 150, w: 150, h: 60, originX: startX + i * 160, originY: height - 150, inSlot: null };
    draggableWords.push(wordObj);
    // 建立目標格子
    targetSlots.push({ x: startX + i * 160, y: height / 2, w: 150, h: 60, word: null });
  }
}

function drawQuestionUI() {
  if (!questions || questions.length === 0) return;

  let q = questions[currentQ];

  // draw box for question
  let boxW = min(900, width * 0.9);
  let boxH = min(420, height * 0.7);
  let x = width / 2 - boxW / 2;
  let y = height / 2 - boxH / 2;

  push();
  fill(8, 10, 35, 220);
  stroke(180, 210, 255);
  strokeWeight(3);
  rect(x, y, boxW, boxH, 18);
  pop();

  // question text
  push();
  noStroke();
  fill(200, 220, 255);
  textSize(28);
  text(q.question, width / 2, y + 50);
  pop();

  // options (4) — 垂直排列
  optionRects = [];
  let optW = boxW * 0.8;
  let optH = 56;
  let startY = y + 110;
  for (let i = 0; i < 4; i++) {
    let ox = width / 2 - optW / 2;
    let oy = startY + i * (optH + 12);
    optionRects.push({x: ox, y: oy, w: optW, h: optH});
    // hover effect: change box color when mouse is over
    let isSelected = (selectedOptionIndex === i);
    let isHover = mouseX >= ox && mouseX <= ox + optW && mouseY >= oy && mouseY <= oy + optH;
    push();
    if (isSelected) {
      stroke(180, 255, 180); // 綠色 highlight 表示已選
      strokeWeight(2.5);
      fill(60, 110, 160, 230);
    } else if (isHover) {
      stroke(100, 180, 255); // 淺藍 highlight
      strokeWeight(2);
      fill(40, 70, 120, 220);
    } else {
      stroke(120);
      strokeWeight(1);
      fill(20, 30, 60, 180);
    }
    rect(ox, oy, optW, optH, 8);
    noStroke();
    fill(isSelected ? 255 : 230);
    textSize(20);
    text(q.options[i], width / 2, oy + optH / 2);
    pop();
  }

  // 確認按鈕
  confirmButton.visible = (selectedOptionIndex !== null);
  if (confirmButton.visible) {
    confirmButton.w = 150;
    confirmButton.h = 50;
    confirmButton.x = width / 2 - confirmButton.w / 2;
    // 計算最後一個選項的底部位置
    let lastOptionY = startY + (4 - 1) * (optH + 12) + optH;
    // 將按鈕放在最後一個選項下方，並加上一些間距
    confirmButton.y = lastOptionY + 15;

    let isHover = mouseX >= confirmButton.x && mouseX <= confirmButton.x + confirmButton.w &&
                  mouseY >= confirmButton.y && mouseY <= confirmButton.y + confirmButton.h;
    push();
    if (isHover) { fill(120, 200, 255); } 
    else { fill(100, 180, 255); }
    rect(confirmButton.x, confirmButton.y, confirmButton.w, confirmButton.h, 10);
    fill(0);
    textSize(22);
    textAlign(CENTER, CENTER);
    text('確認', confirmButton.x + confirmButton.w / 2, confirmButton.y + confirmButton.h / 2);
    pop();
  }
}

function mousePressed() {
  if (state === 'matching') {
    // 檢查是否點擊到已存在的連線以取消它
    for (let i = userConnections.length - 1; i >= 0; i--) {
      const conn = userConnections[i];
      const t = topBoxes[conn.topIdx];
      const b = bottomBoxes[conn.bottomIdx];
      const x1 = t.x, y1 = t.y + t.size / 2;
      const x2 = b.x, y2 = b.y - b.size / 2;

      // 點到線的距離檢測
      const d = distToSegment(mouseX, mouseY, x1, y1, x2, y2);
      if (d < 10) { // 增加點擊容錯範圍
        userConnections.splice(i, 1); // 移除連線
        return; // 處理完畢，結束函式
      }
    }

    // 檢查是否點擊到上方的框以開始連線
    for (let box of topBoxes) {
      let dx = mouseX - box.x;
      let dy = mouseY - box.y;
      // 檢查此上方框是否已經連線
      let alreadyConnected = userConnections.some(conn => conn.topIdx === box.index);
      if (!alreadyConnected && dx * dx + dy * dy <= (box.size / 2) * (box.size / 2)) {
        selectedTopIndex = box.index;
        lineStartX = box.x;
        lineStartY = box.y + box.size / 2;
        return; // 處理完畢
      }
    }

    // 檢查是否點擊確認按鈕
    if (confirmButton.visible && mouseX >= confirmButton.x && mouseX <= confirmButton.x + confirmButton.w && mouseY >= confirmButton.y && mouseY <= confirmButton.y + confirmButton.h) {
      // --- 修正：將紀錄邏輯從 drawResult() 移到此處 ---
      // 在計算分數前，先記錄每一條連線的結果
      for (const conn of userConnections) {
        // 使用 filter 確保不會重複記錄同一個測驗的結果
        const existingRecord = quizRecords.find(r => r.type === '連連看' && r.question === `題目：${matchingPairs[conn.topIdx].chinese}`);
        if (!existingRecord) {
           const isCorrect = isCorrectMatch(conn.topIdx, conn.bottomIdx);
           quizRecords.push({
              type: '連連看',
              question: `題目：${matchingPairs[conn.topIdx].chinese}`,
              score: isCorrect ? 1 : 0,
              isCorrect: isCorrect // 新增 isCorrect 屬性
           });
        }
      }
      // --- 紀錄邏輯結束 ---
      let correctCount = 0;
      for (let conn of userConnections) {
        if (isCorrectMatch(conn.topIdx, conn.bottomIdx)) {
          correctCount++;
        }
      }
      matchingScore = correctCount;
      resultPercent = round((correctCount / matchingPairs.length) * 100);
      state = 'result';
      prepareResultParticles();
      confirmButton.visible = false;
      return;
    }
  } else if (state === 'sentenceScramble') {
    for (let i = draggableWords.length - 1; i >= 0; i--) {
      let word = draggableWords[i];
      if (mouseX > word.x && mouseX < word.x + word.w && mouseY > word.y && mouseY < word.y + word.h) {
        draggingWord = word;
        dragOffsetX = mouseX - word.x;
        dragOffsetY = mouseY - word.y;
        // 如果單詞已在格子裡，要將其從格子中移除
        if (word.inSlot !== null) {
          targetSlots[word.inSlot].word = null;
          word.inSlot = null;
        }
        break;
      }
    }
    // 檢查是否點擊了確認按鈕
    if (confirmButton.visible && mouseX >= confirmButton.x && mouseX <= confirmButton.x + confirmButton.w && mouseY >= confirmButton.y && mouseY <= confirmButton.y + confirmButton.h) {
      checkAnswerAndNextSentence(); // 呼叫檢查與紀錄函式
      confirmButton.visible = false;
      // 由於 checkAnswerAndNextSentence 內部有 setTimeout，
      // 所以這裡不需要再做其他處理
      return;
    }
  }
  if (state === 'quiz') {
    // 1. 檢查是否點擊確認按鈕
    if (confirmButton.visible && mouseX >= confirmButton.x && mouseX <= confirmButton.x + confirmButton.w && mouseY >= confirmButton.y && mouseY <= confirmButton.y + confirmButton.h) {
      let selected = questions[currentQ].options[selectedOptionIndex];
      let isCorrect = (selected === questions[currentQ].correct);
      if (selected === questions[currentQ].correct) {
        score++;
      }

      // 新增紀錄
      quizRecords.push({
        type: '選擇題',
        question: `題目：${questions[currentQ].question}`,
        details: `您的選擇：${selected}`,
        score: isCorrect ? 1 : 0,
        isCorrect: isCorrect
      });

      currentQ++;
      selectedOptionIndex = null; // 重置選擇

      if (currentQ >= questions.length) {
        resultPercent = round((score / questions.length) * 100);
        state = 'result';
        prepareResultParticles();
      }
      return; // 結束本次點擊處理
    }

    // 2. 如果沒點確認鈕，才檢查是否點擊選項
    for (let i = 0; i < optionRects.length; i++) {
      let r = optionRects[i];
      if (mouseX >= r.x && mouseX <= r.x + r.w && mouseY >= r.y && mouseY <= r.y + r.h) {
        selectedOptionIndex = i; // 只記錄選擇，不馬上處理
        return; // 結束本次點擊處理
      }
    }
  } else if (state === 'result') {
    // 點擊結果畫面可回到等待（或重新開始）
    // 這裡讓點擊重新顯示 overlay 以便重試
    let ov = document.getElementById('titleOverlay');
    if (ov) ov.style.display = 'flex';
    // quizRecords = []; // 移除此行，不在這裡清空紀錄

    state = 'waiting';
    particles = [];
    currentQ = 0;
    score = 0;
    selectedTopIndex = null;
    userConnections = [];
    confirmButton.visible = false;
  }
}

// 更新紀錄視窗內容的函式
function updateRecordBox() {
  const recordBox = document.querySelector('.record-box');
  if (!recordBox) return;

  // 清空舊內容
  recordBox.innerHTML = '';

  if (quizRecords.length === 0) {
    recordBox.innerHTML = '<p>目前沒有任何紀錄。</p>';
    return;
  }

  quizRecords.forEach(record => {
    // 根據紀錄類型產生不同的 HTML 結構
    if (record.type === '選擇題') {
      const resultClass = record.isCorrect ? 'correct' : 'incorrect';
      recordBox.innerHTML += `<div class="record-item"><p>【${record.type}】 ${record.question}</p><p>${record.details} - <span class="${resultClass}">得分: ${record.score}</span></p></div>`;
    } else if (record.type === '句子重組') {
      // 新增對「句子重組」類型的處理
      const resultClass = record.isCorrect ? 'correct' : 'incorrect';
      recordBox.innerHTML += `<div class="record-item"><p>【${record.type}】 ${record.question}</p><p>${record.details} - <span class="${resultClass}">得分: ${record.score}</span></p></div>`;
    } else if (record.type === '連連看') {
      // 修改「連連看」的處理方式
      const resultClass = record.isCorrect ? 'correct' : 'incorrect';
      recordBox.innerHTML += `<div class="record-item"><p>【${record.type}】 ${record.question} - <span class="${resultClass}">得分: ${record.score}</span></p></div>`;
    }
  });
}

function mouseDragged() {
  if (state === 'sentenceScramble' && draggingWord) {
    draggingWord.x = mouseX - dragOffsetX;
    draggingWord.y = mouseY - dragOffsetY;
  }
}

function prepareResultParticles() {
  particles = [];
  if (resultPercent >= 60) {
    // 很棒！ -> 👍 從下往上噴發
    for (let i = 0; i < 60; i++) {
      particles.push(new ResultParticle(random(width), height + random(10, 300), random(-6, -2), 'thumb_up'));
    }
  } else {
    // 再加油！ -> 😢 從上往下掉落
    for (let i = 0; i < 60; i++) {
      particles.push(new ResultParticle(random(width), random(-400, -10), random(1, 3), 'sad_face'));
    }
  }
}

function drawMatchingUI() {
  if (!matchingPairs || matchingPairs.length === 0) return;

  let n = matchingPairs.length;
  // 調整：加大框與間距，並將日文框放在中間下方
  let boxSize = 120; // 放大框
  let spacing = 170; // 更寬的水平間距
  let marginTop = 80;
  // 往下移 5 公分（用像素換算，1cm ≈ 96/2.54 px）
  let cmToPx = (cm) => (96 / 2.54) * cm;
  // 先前已下移 5cm，使用者要求再下移額外 5cm → 共 10cm
  let extraDown = round(cmToPx(10)); // 大約 380 px
  let bottomY = marginTop + 260 + extraDown; // 日文框放在中間偏下的位置，再下移 10cm
  
  // 置中計算：計算所有方框的總寬度，然後計算起始位置
  let totalWidth = (n - 1) * spacing + boxSize;
  let marginLeft = (width - totalWidth) / 2;

  // draw top boxes (Chinese)
  topBoxes = [];
  push();
  fill(8, 10, 35);
  stroke(180, 210, 255);
  strokeWeight(3);
  for (let i = 0; i < n; i++) {
    let x = marginLeft + boxSize / 2 + i * spacing;
    let y = marginTop;
    topBoxes.push({x, y, size: boxSize, index: i});
    
    // highlight if selected
    if (selectedTopIndex === i) {
      fill(100, 150, 200, 200);
    } else {
      fill(20, 30, 60, 200);
    }
    rect(x - boxSize / 2, y - boxSize / 2, boxSize, boxSize, 12);
  }
  pop();

  // draw bottom boxes (Japanese) - 打亂順序
  bottomBoxes = [];
  push();
  fill(8, 10, 35);
  stroke(180, 210, 255);
  strokeWeight(3);
  for (let i = 0; i < n; i++) {
    let x = marginLeft + boxSize / 2 + i * spacing;
    let y = bottomY; // 使用與上方相同的水平間距，垂直位置置中下方
    bottomBoxes.push({x, y, size: boxSize, index: i});
    
    // check if already connected
    let isConnected = userConnections.some(conn => conn.bottomIdx === i);
    if (isConnected) {
      fill(100, 200, 100, 200);
    } else {
      fill(20, 30, 60, 200);
    }
    rect(x - boxSize / 2, y - boxSize / 2, boxSize, boxSize, 12);
  }
  pop();

  // draw text in boxes - 放大字體
  push();
  noStroke();
  fill(230);
  textSize(24); // 放大字體
  textAlign(CENTER, CENTER);
  for (let i = 0; i < n; i++) {
    // 頂部使用 topOrder 來顯示被打亂的中文
    let topIdx = (topOrder && topOrder[i] !== undefined) ? topOrder[i] : i;
    text(matchingPairs[topIdx].chinese, topBoxes[i].x, topBoxes[i].y);
    // 底部使用 bottomOrder 來顯示被打亂的日文
    let bottomIdx = (bottomOrder && bottomOrder[i] !== undefined) ? bottomOrder[i] : i;
    text(matchingPairs[bottomIdx].japanese, bottomBoxes[i].x, bottomBoxes[i].y);
  }
  pop();

  // draw lines for completed connections
  push();
  strokeWeight(5); // 加粗
  for (let conn of userConnections) {
    let t = topBoxes[conn.topIdx];
    let b = bottomBoxes[conn.bottomIdx];
    
    // 所有線條統一為淺藍色
    stroke(180, 210, 255, 200); // 淺藍色
    line(t.x, t.y + t.size / 2, b.x, b.y - b.size / 2);
  }
  pop();

  // draw dragging line
  if (selectedTopIndex !== null && mouseIsPressed) {
    let t = topBoxes[selectedTopIndex];
    push();
    strokeWeight(5); // 加粗
    stroke(180, 210, 255, 200); // 淺藍色
    line(t.x, t.y + t.size / 2, mouseX, mouseY);
    pop();
  }

  // 如果所有項目都已連接，顯示確認按鈕
  confirmButton.visible = (userConnections.length === matchingPairs.length);
  if (confirmButton.visible) {
    confirmButton.w = 180;
    confirmButton.h = 60;
    confirmButton.x = width / 2 - confirmButton.w / 2;
    confirmButton.y = height - confirmButton.h - 40;

    let isHover = mouseX >= confirmButton.x && mouseX <= confirmButton.x + confirmButton.w &&
                  mouseY >= confirmButton.y && mouseY <= confirmButton.y + confirmButton.h;
    push();
    if (isHover) {
      fill(120, 200, 255);
    } else {
      fill(100, 180, 255);
    }
    rect(confirmButton.x, confirmButton.y, confirmButton.w, confirmButton.h, 10);
    fill(0);
    textSize(24);
    text('完成，看結果', width / 2, confirmButton.y + confirmButton.h / 2);
    pop();
  }
}

function drawSentenceScrambleUI() {
  if (!sentences || sentences.length === 0) return;

  let current = sentences[currentSentenceIdx];

  // 1. 顯示中文提示
  push();
  fill(220);
  textSize(32);
  text(`提示：${current.chinese_hint}`, width / 2, 100);
  pop();

  // 2. 繪製目標格子
  push();
  for (let slot of targetSlots) {
    stroke(180, 210, 255);
    strokeWeight(2);
    fill(20, 30, 60, 150);
    rect(slot.x, slot.y, slot.w, slot.h, 8);
  }
  pop();

  // 3. 繪製可拖曳的單詞
  push();
  for (let word of draggableWords) {
    // 如果單詞正在被拖曳，給它一個高亮邊框
    if (word === draggingWord) {
      stroke(255, 255, 0);
      strokeWeight(3);
    } else {
      stroke(120);
      strokeWeight(1);
    }
    fill(40, 70, 120, 220);
    rect(word.x, word.y, word.w, word.h, 8);
    
    noStroke();
    fill(230);
    textSize(22);
    textAlign(CENTER, CENTER);
    text(word.text, word.x + word.w / 2, word.y + word.h / 2);
  }
  pop();

  // 檢查是否所有格子都填滿了，是的話顯示確認按鈕
  let allSlotsFilled = targetSlots.every(slot => slot.word !== null);
  confirmButton.visible = allSlotsFilled;

  if (confirmButton.visible) {
    confirmButton.w = 150;
    confirmButton.h = 50;
    confirmButton.x = width / 2 - confirmButton.w / 2;
    confirmButton.y = height - 80; // 放在單詞區下方

    let isHover = mouseX >= confirmButton.x && mouseX <= confirmButton.x + confirmButton.w &&
                  mouseY >= confirmButton.y && mouseY <= confirmButton.y + confirmButton.h;
    push();
    if (isHover) { fill(120, 200, 255); } 
    else { fill(100, 180, 255); }
    rect(confirmButton.x, confirmButton.y, confirmButton.w, confirmButton.h, 10);
    fill(0);
    textSize(22);
    textAlign(CENTER, CENTER);
    text('確認', confirmButton.x + confirmButton.w / 2, confirmButton.y + confirmButton.h / 2);
    pop();
  }
}

function drawResult() {
  // show score
  push();
  noStroke();
  fill(220);
  textSize(36);
  textAlign(CENTER, CENTER);
  let totalScore, userScore;
  if (quizMode === 'multiChoice') { totalScore = questions.length; userScore = score; }
  else if (quizMode === 'matching') { totalScore = matchingPairs.length; userScore = matchingScore; }
  else if (quizMode === 'sentenceScramble') { totalScore = sentences.length; userScore = sentenceScore; }

  text(`得分：${userScore} / ${totalScore} (${resultPercent}%)`, width / 2, 80);
  pop();

  // 根據分數顯示鼓勵訊息（適用於所有測驗模式）
  push();
  noStroke();
  fill(255, 255, 120); // 使用亮黃色以突顯訊息
  textSize(60);
  textAlign(CENTER, CENTER);
  if (resultPercent >= 60) {
    text('很棒！', width / 2, height / 2 - 50);
  } else {
    text('再加油！', width / 2, height / 2 - 50);
  }
  pop();

  // update particles
  for (let p of particles) {
    p.update();
    p.show();
  }

  // 統一在此處記錄 SCORM 成績，確保在顯示結果時才送出
  if (frameCount === particles[0]?.initialFrame) {
    let userScore, totalScore;
    if (quizMode === 'multiChoice') {
      userScore = score; 
      totalScore = questions.length;
    } else if (quizMode === 'matching') {
      // 重新計算一次最終分數
      matchingScore = 0;
      for (const conn of userConnections) { // 這裡只計算分數，不再記錄
        if (isCorrectMatch(conn.topIdx, conn.bottomIdx)) {
            matchingScore++;
        }
      }
      userScore = matchingScore; 
      totalScore = matchingPairs.length;
    } else if (quizMode === 'sentenceScramble') {
      userScore = sentenceScore; 
      totalScore = sentences.length;
    }

    if (userScore !== undefined) {
      resultPercent = round((userScore / totalScore) * 100);
      scorm_setScore(resultPercent, 100, 0);
      if (resultPercent >= 60) {
        scorm_setPassed();
      } else {
        scorm_setFailed();
      }
      scorm_save();
    }
  }
}

function mouseReleased() {
  if (state === 'sentenceScramble' && draggingWord) {
    let droppedInSlot = false;
    for (let i = 0; i < targetSlots.length; i++) {
      let slot = targetSlots[i];
      // 檢查是否釋放在某個格子上
      if (mouseX > slot.x && mouseX < slot.x + slot.w && mouseY > slot.y && mouseY < slot.y + slot.h) {
        // 如果格子是空的，就放進去
        if (slot.word === null) {
          draggingWord.x = slot.x;
          draggingWord.y = slot.y;
          slot.word = draggingWord;
          draggingWord.inSlot = i;
          droppedInSlot = true;
          break;
        }
      }
    }

    // 如果沒有放在任何有效的空格子上，就彈回原位
    if (!droppedInSlot) {
      draggingWord.x = draggingWord.originX;
      draggingWord.y = draggingWord.originY;
    }
    
    draggingWord = null;
  }

  if (state === 'matching' && selectedTopIndex !== null) {
    // check if released on a bottom box - 允許連任何下方方框
    for (let box of bottomBoxes) {
      let dx = mouseX - box.x;
      let dy = mouseY - box.y;
      if (dx * dx + dy * dy <= (box.size / 2) * (box.size / 2)) {
        // connection made
        let topIdx = selectedTopIndex;
        let bottomIdx = box.index;
        
        // 檢查是否已連接過此下方選項
        let isBottomBoxConnected = userConnections.some(conn => conn.bottomIdx === bottomIdx);
        if (!isBottomBoxConnected) {
          // 無條件允許連接（計算正確性交由結果頁判定）
          userConnections.push({topIdx, bottomIdx});
        }
        
        selectedTopIndex = null;
        
        break;
      }
    }
  }
}

// 判斷連接是否正確的輔助函數
function isCorrectMatch(topIdx, bottomIdx) {
  // topIdx 是視覺上的索引，需要透過 topOrder 轉換成原始的 matchingPairs 索引
  let actualTopIdx = (topOrder && topOrder[topIdx] !== undefined) ? topOrder[topIdx] : topIdx;
  // 取得上方的日文
  let topJapanese = matchingPairs[actualTopIdx].japanese;
  // bottomIdx 是底部顯示的索引（0..n-1），需要映射到底層的 matchingPairs 索引
  let actualBottomIdx = (bottomOrder && bottomOrder[bottomIdx] !== undefined) ? bottomOrder[bottomIdx] : bottomIdx;
  let bottomJapanese = matchingPairs[actualBottomIdx].japanese;
  return topJapanese === bottomJapanese;
}

// 計算點到線段的最短距離
function distToSegment(px, py, x1, y1, x2, y2) {
  const l2 = (x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2);
  if (l2 === 0) return dist(px, py, x1, y1); // 線段其實是一個點
  
  // 投影點 t 在線段上的位置 (0=x1,y1, 1=x2,y2)
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = max(0, min(1, t)); // 將 t 限制在 [0, 1] 之間，確保是線段上的點

  // 計算投影點座標
  const projX = x1 + t * (x2 - x1);
  const projY = y1 + t * (y2 - y1);

  // 回傳點到投影點的距離
  return dist(px, py, projX, projY);
}


// particle for result animation
class ResultParticle {
  constructor(x, y, vy, type) {
    this.x = x;
    this.y = y;
    this.vy = vy;
    this.type = type; // 'thumb_up' or 'sad_face'
    this.vx = random(-1, 1);
    this.size = random(18, 36);
  }
  update() {
    this.x += this.vx;
    this.y += this.vy;
    if (this.type === 'thumb_up') {
      // 向上噴發的加速度
      this.vy -= 0.05;
    } else {
      // 向下掉落的重力
      this.vy += 0.02;
    }
  }
  show() {
    push();
    textSize(this.size);
    textAlign(CENTER, CENTER);
    noStroke(); // 確保 emoji 沒有邊框
    fill(255); // 明確設定 emoji 的顏色為白色，解決不顯示的問題
    if (this.type === 'thumb_up') {
      text('👍', this.x, this.y);
    } else { // 'sad_face'
      text('😢', this.x, this.y);
    }
    pop();
  }
}

// SkyShape background (stars & moons) kept similar to original
class SkyShape {
  constructor() {
    this.reset();
  }
  reset() {
    let angle = random(TWO_PI);
    let radius = random(50, width / 2);
    this.x = cos(angle) * radius;
    this.y = sin(angle) * radius;
    this.z = random(width);
    this.type = random() < 0.8 ? 'star' : 'moon';
    this.size = random(8, 32);
    this.color = color(random(160, 200), random(190, 230), 255, 220);
  }
  update() {
    this.z -= 8;
    if (this.z < 1) {
      this.reset();
      this.z = width;
    }
  }
  show() {
    let sx = (this.x / this.z) * width;
    let sy = (this.y / this.z) * height;
    let r = map(this.z, 0, width, this.size, 0);
    push();
    translate(sx, sy);
    let glowLayers = 6;
    for (let i = glowLayers; i > 0; i--) {
      let alpha = map(i, 0, glowLayers, 0, 80);
      stroke(red(this.color), green(this.color), blue(this.color), alpha);
      strokeWeight(i * 0.4);
      noFill();
      if (this.type === 'star') drawStar(0, 0, r * 0.4, r, 5);
      else drawMoon(0, 0, r);
    }
    stroke(this.color);
    strokeWeight(1.2);
    noFill();
    if (this.type === 'star') drawStar(0, 0, r * 0.4, r, 5);
    else drawMoon(0, 0, r);
    pop();
  }
}

// ⭐ 五角星
function drawStar(x, y, radius1, radius2, npoints) {
  let angle = TWO_PI / npoints;
  let halfAngle = angle / 2.0;
  beginShape();
  for (let a = 0; a < TWO_PI; a += angle) {
    let sx = x + cos(a) * radius2;
    let sy = y + sin(a) * radius2;
    vertex(sx, sy);
    sx = x + cos(a + halfAngle) * radius1;
    sy = y + sin(a + halfAngle) * radius1;
    vertex(sx, sy);
  }
  endShape(CLOSE);
}

// 🌙 弦月
function drawMoon(x, y, r) {
  push();
  ellipse(x, y, r);
  fill(8, 10, 35);
  noStroke();
  ellipse(x + r * 0.3, y, r);
  pop();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
