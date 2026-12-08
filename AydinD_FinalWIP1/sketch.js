const W = 640;
const H = 400;
const WIN_SCORE = 10;

const PADDLE_W = 10;
const PADDLE_H = 70;
const PADDLE_SPEED = 6;
const PADDLE_MARGIN = 20;

const BALL_SIZE = 14;
const BALL_START_SPEED = 5;
const BALL_MAX_SPEED = 11;

const LED_FLASH_FRAMES = 30; // ~0.5 s

let leftPaddle, rightPaddle, ball;
let leftScore = 0;
let rightScore = 0;
let gameOver = false;
let winner = "";
let serveDelay = 0;


let greenFlash = 0;
let redFlash = 0;
let ledGreen = false;
let ledRed = false;


let port, writer, reader;
let serialBuffer = "";
let hwConnected = false;
let awaitingReply = false;
let lastSendTime = 0;
let connectBtn;


const hw = { leftUp: false, leftDown: false, rightUp: false, rightDown: false, restart: false };
let prevHwRestart = false;

function setup() {
  createCanvas(W, H);
  textFont("monospace");

  connectBtn = createButton("Connect ESP32");
  connectBtn.mousePressed(connectSerial);
  if (!("serial" in navigator)) {
    connectBtn.html("Web Serial not supported (use Chrome or Edge)");
    connectBtn.attribute("disabled", "");
  }

  restartGame();
}

function draw() {
  background(0);
  drawCourt();

  if (!gameOver) {
    handleInput();
    updateBall();
  }

  // Restart button on the controller 
  if (hw.restart && !prevHwRestart) restartGame();
  prevHwRestart = hw.restart;

  updateLeds();
  serialUpdate();

  drawPaddles();
  drawBall();
  drawScores();

  if (gameOver) drawGameOver();
}


function restartGame() {
  leftScore = 0;
  rightScore = 0;
  gameOver = false;
  winner = "";
  greenFlash = 0;
  redFlash = 0;
  leftPaddle = { x: PADDLE_MARGIN, y: H / 2 - PADDLE_H / 2 };
  rightPaddle = { x: W - PADDLE_MARGIN - PADDLE_W, y: H / 2 - PADDLE_H / 2 };
  resetBall(random([-1, 1]));
}

function resetBall(direction) {
  ball = {
    x: W / 2,
    y: H / 2,
    vx: BALL_START_SPEED * direction,
    vy: random(-3, 3),
  };
  serveDelay = 45;
}


function handleInput() {
  const leftUp = hw.leftUp || keyIsDown(87); // W
  const leftDown = hw.leftDown || keyIsDown(83); // S
  const rightUp = hw.rightUp || keyIsDown(UP_ARROW);
  const rightDown = hw.rightDown || keyIsDown(DOWN_ARROW);

  if (leftUp) leftPaddle.y -= PADDLE_SPEED;
  if (leftDown) leftPaddle.y += PADDLE_SPEED;
  if (rightUp) rightPaddle.y -= PADDLE_SPEED;
  if (rightDown) rightPaddle.y += PADDLE_SPEED;

  leftPaddle.y = constrain(leftPaddle.y, 0, H - PADDLE_H);
  rightPaddle.y = constrain(rightPaddle.y, 0, H - PADDLE_H);
}

function keyPressed() {
  if (gameOver && (key === "r" || key === "R" || keyCode === ENTER)) {
    restartGame();
  }
  if (keyCode === UP_ARROW || keyCode === DOWN_ARROW) return false;
}


// how ball works
function updateBall() {
  if (serveDelay > 0) {
    serveDelay--;
    return;
  }

  ball.x += ball.vx;
  ball.y += ball.vy;

  if (ball.y - BALL_SIZE / 2 <= 0) {
    ball.y = BALL_SIZE / 2;
    ball.vy *= -1;
  } else if (ball.y + BALL_SIZE / 2 >= H) {
    ball.y = H - BALL_SIZE / 2;
    ball.vy *= -1;
  }

  if (ball.vx < 0 && hitsPaddle(leftPaddle)) {
    bounceOffPaddle(leftPaddle, 1);
    ball.x = leftPaddle.x + PADDLE_W + BALL_SIZE / 2;
  } else if (ball.vx > 0 && hitsPaddle(rightPaddle)) {
    bounceOffPaddle(rightPaddle, -1);
    ball.x = rightPaddle.x - BALL_SIZE / 2;
  }

  if (ball.x < -BALL_SIZE) {
    rightScore++;
    redFlash = LED_FLASH_FRAMES;
    pointScored(1);
  } else if (ball.x > W + BALL_SIZE) {
    leftScore++;
    greenFlash = LED_FLASH_FRAMES;
    pointScored(-1);
  }
}

function hitsPaddle(p) {
  return (
    ball.x + BALL_SIZE / 2 >= p.x &&
    ball.x - BALL_SIZE / 2 <= p.x + PADDLE_W &&
    ball.y + BALL_SIZE / 2 >= p.y &&
    ball.y - BALL_SIZE / 2 <= p.y + PADDLE_H
  );
}

function bounceOffPaddle(p, direction) {
  const offset = (ball.y - (p.y + PADDLE_H / 2)) / (PADDLE_H / 2);
  const speed = min(sqrt(ball.vx * ball.vx + ball.vy * ball.vy) + 0.5, BALL_MAX_SPEED);
  const angle = offset * radians(55);
  ball.vx = direction * speed * cos(angle);
  ball.vy = speed * sin(angle);
}

function pointScored(serveDirection) {
  if (leftScore >= WIN_SCORE) {
    gameOver = true;
    winner = "LEFT PLAYER";
  } else if (rightScore >= WIN_SCORE) {
    gameOver = true;
    winner = "RIGHT PLAYER";
  } else {
    resetBall(serveDirection);
  }
}

//LEDs
function updateLeds() {
  // Winner's LED stays on at game over; otherwise flash briefly on a point
  ledGreen = (gameOver && winner === "LEFT PLAYER") || greenFlash > 0;
  ledRed = (gameOver && winner === "RIGHT PLAYER") || redFlash > 0;
  if (greenFlash > 0) greenFlash--;
  if (redFlash > 0) redFlash--;
}

//serial call and response
async function connectSerial() {
  try {
    port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    writer = port.writable.getWriter();
    hwConnected = true;
    awaitingReply = false;
    connectBtn.html("ESP32 connected");
    connectBtn.attribute("disabled", "");
    readLoop();
  } catch (err) {
    console.error("Serial connection failed:", err);
  }
}

async function readLoop() {
  const decoder = new TextDecoder();
  reader = port.readable.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      serialBuffer += decoder.decode(value);

      let newline;
      while ((newline = serialBuffer.indexOf("\n")) >= 0) {
        const line = serialBuffer.slice(0, newline).trim();
        serialBuffer = serialBuffer.slice(newline + 1);
        handleSerialLine(line);
      }
    }
  } catch (err) {
    console.error("Serial read error:", err);
  } finally {
    reader.releaseLock();
    hwConnected = false;
    connectBtn.html("ESP32 disconnected - reload to reconnect");
  }
}

function handleSerialLine(line) {
  if (line === "READY") {
    // The board is calling out; answer with the next command right away
    awaitingReply = false;
    return;
  }
  const parts = line.split(",");
  if (parts.length === 5) {
    hw.leftUp = parts[0] === "1";
    hw.leftDown = parts[1] === "1";
    hw.rightUp = parts[2] === "1";
    hw.rightDown = parts[3] === "1";
    hw.restart = parts[4] === "1";
    awaitingReply = false; // got the response, free to send the next call
  }
}

function serialUpdate() {
  if (!hwConnected) return;
  // Send the next command once the last one was answered
  // (or resend if no reply arrived within 250 ms)
  if (!awaitingReply || millis() - lastSendTime > 250) {
    const msg = (ledGreen ? 1 : 0) + "," + (ledRed ? 1 : 0) + "\n";
    writer.write(new TextEncoder().encode(msg)).catch(console.error);
    awaitingReply = true;
    lastSendTime = millis();
  }
}

//the game visuals
function drawCourt() {
  stroke(255);
  strokeWeight(3);
  noFill();
  line(0, 1, W, 1);
  line(0, H - 1, W, H - 1);
  strokeWeight(2);
  for (let y = 10; y < H; y += 24) {
    line(W / 2, y, W / 2, y + 12);
  }
}

function drawPaddles() {
  noStroke();
  fill(255);
  rect(leftPaddle.x, leftPaddle.y, PADDLE_W, PADDLE_H);
  rect(rightPaddle.x, rightPaddle.y, PADDLE_W, PADDLE_H);
}

function drawBall() {
  noStroke();
  fill(255);
  circle(ball.x, ball.y, BALL_SIZE);
}

function drawScores() {
  noStroke();
  fill(255);
  textSize(36);
  textAlign(CENTER, TOP);
  text(leftScore, W / 4, 12);
  text(rightScore, (3 * W) / 4, 12);
}

function drawGameOver() {
  noStroke();
  fill(0, 190);
  rect(0, 0, W, H);

  fill(255);
  textAlign(CENTER, CENTER);
  textSize(36);
  text("GAME OVER", W / 2, H / 2 - 40);
  textSize(22);
  text(winner + " WINS!", W / 2, H / 2 + 5);
  textSize(14);
  text("Press the restart button (or R) to play again", W / 2, H / 2 + 45);
}