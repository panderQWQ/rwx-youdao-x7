/* 验证：双击同类型选择 */
#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
static void step(float sec){ for(float t=0;t<sec;t+=1/60.0f) game_update(1/60.0f); }
int main(void){
  game_init(960,266);
  game_tap(480,206);
  game_tap(892,116);
  game_tap(300,90);
  game_tap(892,116); game_tap(400,90);   /* tank 2 */
  game_tap(892,116); game_tap(500,90);   /* tank 3 */
  /* 也放一个不同单位 */
  game_tap(892,116); game_tap(200,90);
  game_debug_dump();
  /* 双击第一个坦克 */
  game_tap(300,90); step(0.1f);
  game_tap(300,90); step(0.1f);
  game_debug_dump();
  return 0;
}
