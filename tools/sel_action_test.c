/* 验证: 选中一个工厂后, 侧栏是否切换成该工厂的建造动作 */
#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);            /* start sandbox */
  /* 放一个 landFactory: 建筑 tab -> card 2 (landFactory 700) */
  game_tap(872+66+11, 94);      /* 建筑 tab */
  game_tap(892, 116);           /* card 0 */
  game_tap(400, 100);
  game_debug_dump();
  /* 选中它 */
  game_tap(400, 100);
  game_render(fb,960);
  { FILE*f=fopen("build/sel_action.ppm","wb"); fprintf(f,"P6\n960 266\n255\n");
    for(int i=0;i<960*266;i++){unsigned char c[3]={(fb[i]>>16)&255,(fb[i]>>8)&255,fb[i]&255};fwrite(c,1,3,f);} fclose(f); }
  game_debug_dump();
  return 0;
}
