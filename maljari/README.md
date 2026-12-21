# 말자리 · 녹음 스크립트

녹음·영상 파형을 보며 스크립트 문장과 단어를 눌러 해당 대화 구간으로 바로 이동하는 앱입니다.

## 기능
- mp3·wav·m4a·mp4·avi 등 재생, 음량 파형 클릭 이동
- Whisper 기반 텍스트 변환(브라우저에서 실행, 첫 실행 시 모델 다운로드)
- 화자 배지 표시·이름 변경, 시간별 스크립트
- 단어 클릭 시 해당 위치로 이동, 재생 중인 단어 강조
- 기존 txt·srt·vtt·csv·xlsx 스크립트 가져오기 및 녹음 길이에 맞춰 시간 배정
- 전체/선택 문장 TXT·SRT·VTT 추출, 선택 구간 WAV 추출, 공유
- 환경설정: 앞뒤/큰/미세 이동 초수, 키보드 단축키
- 화면 모드: 시스템 / 기본(라이트) / 다크

> 개인정보 보호: 이 저장소에는 개인 녹음·스크립트·데이터베이스가 포함되지 않습니다. 파일은 기본적으로 사용자의 기기에서 처리됩니다. Whisper·엑셀 라이브러리는 CDN에서 불러옵니다.

## 웹 버전
`web/index.html`을 브라우저로 열거나 정적 호스팅(GitHub Pages 등)에 `web/` 폴더를 배포하세요.
로컬 서버 예시:

```bash
cd web && python3 -m http.server 8080
```

## 앱 버전 (폰)
1. 웹 버전을 PWA로 설치: Android Chrome 메뉴 → 앱 설치, iPhone Safari 공유 → 홈 화면에 추가.
2. 네이티브 패키징(Capacitor):

```bash
cd app && npm install && npx cap add android && npx cap sync && npx cap open android
```

iOS는 macOS에서 `npx cap add ios` 후 Xcode로 빌드합니다.

## PC 버전 (Windows/macOS/Linux)
Electron 패키지입니다.

```bash
cd pc && npm install && npm start
npm run dist:win   # Windows 설치 파일
```

설치 후 녹음 파일을 우클릭 → 연결 프로그램 → 말자리를 선택하면 앱으로 열 수 있습니다. PWA로 설치한 경우에도 Windows 파일 연결 목록에 나타날 수 있습니다.

## 키보드
- Space: 재생/정지
- ←/→: 설정한 초수만큼 이동, Shift+←/→: 큰 이동
- , / . : 미세 이동
- ↑/↓: 이전/다음 문장
