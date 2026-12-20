/* 寻路验证：挡建筑绕行 + 转向代价 */
#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);            /* start sandbox */
  /* building tab: x=872+66+11, y=94 */
  game_tap(872+66+11, 94);
  game_tap(892, 120);           /* card0 building */
  game_tap(400, 120);
  game_debug_dump();
  /* land tab, place tank left of building */
  game_tap(872+11, 94);
  game_tap(892, 120);
  game_tap(250, 120);
  game_debug_dump();
  /* select tank, order move right of building */
  game_tap(250,120);
  game_tap(560,120);
  for(int i=0;i<600;i++) game_update(1/60.0f);
  game_debug_dump();
  return 0;
}
