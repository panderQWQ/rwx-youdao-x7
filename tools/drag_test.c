/* 验证：拖拽框选能选中多个单位 */
#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);               /* start sandbox */
  game_tap(892,116);                /* land card 0 = tank */
  game_tap(300,90);
  game_tap(892,116); game_tap(360,90);   /* re-arm card, place again */
  game_tap(892,116); game_tap(420,90);
  game_debug_dump();
  /* drag box over the three tanks */
  game_drag_begin(270, 70);
  game_drag_move(300, 90);
  game_drag_move(450, 110);
  game_drag_end(450, 110);
  game_debug_dump();
  game_render(fb,960);
  { FILE*f=fopen("build/drag.ppm","wb"); fprintf(f,"P6\n960 266\n255\n");
    for(int i=0;i<960*266;i++){unsigned char c[3]={(fb[i]>>16)&255,(fb[i]>>8)&255,fb[i]&255};fwrite(c,1,3,f);} fclose(f); }
  return 0;
}
