/* 打印 ui_layout 决策：选中一个单位后的侧栏按钮坐标 */
#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);          /* sandbox */
  game_tap(90,196);           /* select our HQ */
  game_render(fb,960);
  game_debug_dump();
  printf("H=266 HUD_H=0 SIDEBAR_MINIMAP=88 SIDEBAR_W=88\n");
  return 0;
}
