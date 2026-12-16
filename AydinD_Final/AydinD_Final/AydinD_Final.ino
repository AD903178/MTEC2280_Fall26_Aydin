const int BTN_LEFT_UP = 4;
const int BTN_LEFT_DOWN = 5;
const int BTN_RIGHT_UP = 6;
const int BTN_RIGHT_DOWN = 7;
const int BTN_RESTART = 15;

const int LED_GREEN = 9;
const int LED_RED = 10;

//buttons
int pressed(int pin) {
  return digitalRead(pin) == LOW ? 1 : 0;
}

void setup() {
  Serial.begin(115200);
  Serial.setTimeout(20);

  pinMode(BTN_LEFT_UP, INPUT_PULLUP);
  pinMode(BTN_LEFT_DOWN, INPUT_PULLUP);
  pinMode(BTN_RIGHT_UP, INPUT_PULLUP);
  pinMode(BTN_RIGHT_DOWN, INPUT_PULLUP);
  pinMode(BTN_RESTART, INPUT_PULLUP);

  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_RED, OUTPUT);
  digitalWrite(LED_GREEN, LOW);
  digitalWrite(LED_RED, LOW);

  // Handshake
  while (Serial.available() <= 0) {
    Serial.println("READY");
    delay(300);
  }
}

void loop() {
  if (Serial.available() > 0) {
    String line = Serial.readStringUntil('\n');
    int comma = line.indexOf(',');
    if (comma > 0) {
      int green = line.substring(0, comma).toInt();
      int red = line.substring(comma + 1).toInt();
      digitalWrite(LED_GREEN, green ? HIGH : LOW);
      digitalWrite(LED_RED, red ? HIGH : LOW);
    }

    // Responds with the current button states
    Serial.print(pressed(BTN_LEFT_UP));
    Serial.print(',');
    Serial.print(pressed(BTN_LEFT_DOWN));
    Serial.print(',');
    Serial.print(pressed(BTN_RIGHT_UP));
    Serial.print(',');
    Serial.print(pressed(BTN_RIGHT_DOWN));
    Serial.print(',');
    Serial.println(pressed(BTN_RESTART));
  }
}
