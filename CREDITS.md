# 크레딧

## 강아지 · 손 (Sketchfab, CC BY 4.0 — http://creativecommons.org/licenses/by/4.0/)
- 보리: "lying golden retriever dog" by SALT21_Content_Realization (www.salt21.de) — https://sketchfab.com/3d-models/lying-golden-retriever-dog-fbe95b8b4c944b2eb7ae89b138e6da34
- 장군: "Sleeping dog 02" by thuberchs — https://sketchfab.com/3d-models/sleeping-dog-02-faa9f521b7eb4e02b2bd6701a42318d9
- 누룽지: "Sleeping Dog 2 (Scaniverse)" by JFN (db4) — https://sketchfab.com/3d-models/sleeping-dog-2-scaniverse-d933718c65644d36a0cfe1160c46a197
- 손: "First Person hands rigged" by David Fischer — https://sketchfab.com/3d-models/first-person-hands-rigged-547a45535f0c4fe787948f7a7a6a88db

강아지는 모두 실제 강아지를 3D 스캔한 모델이에요. 스캔에 함께 찍힌 바닥은 잘라 내고(`tools/prep-dog.mjs`) 방향을 맞췄어요. 게임에서는 몸 위에 털을 코드로 한 올씩(데스크톱 약 32만 가닥) 심었고, 보리는 털색을 골든 리트리버 색으로 바꿨어요. 숨쉬기 · 꼬리 흔들기 · 뒷다리 버둥 · 귀 쫑긋은 코드로 몸을 구부려 만든 움직임이에요.
손은 오른팔만 쓰고, 피부 재질과 집는 손 모양은 코드로 만들었어요.

## 방 · 소품 (Poly Haven, CC0)
- HDRI "Lythwood Room" — https://polyhaven.com/a/lythwood_room
- 텍스처 "Herringbone Parquet", "Fabric Pattern 05" — https://polyhaven.com
- 모델 "Throw Pillows 01", "Rubber Duck Toy", "Wicker Basket 01" — https://polyhaven.com

## 코드로 만든 것
- 털 (가닥마다 결 · 엉킴 · 윤기), 빠지는 속털, 빗에 엉긴 털 뭉치, 털 더미, 날리는 털
- 슬리커 브러시 (나무 손잡이 · 고무 쿠션 · 쇠핀)
- 모든 소리 (Web Audio 합성)

## 라이브러리
- three.js (MIT)
