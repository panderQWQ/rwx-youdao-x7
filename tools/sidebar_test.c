/* 侧栏验证：不同单位放置后侧栏图标是否为单位原型贴图 */
#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);                 /* start */
  game_tap(892,116);                 /* land card 0 = tank */
  game_tap(300,90);
  game_tap(420,90);
  game_tap(540,90);
  game_render(fb,960);
  { FILE*f=fopen("build/side_test.ppm","wb"); fprintf(f,"P6\n960 266\n255\n");
    for(int i=0;i<960*266;i++){unsigned char c[3]={(fb[i]>>16)&255,(fb[i]>>8)&255,fb[i]&255};fwrite(c,1,3,f);} fclose(f); }
  game_debug_dump();
  return 0;
}
