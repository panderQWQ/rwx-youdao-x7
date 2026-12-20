package io.github.rwx.gles

import android.opengl.GLES20

/** 一个 2D 纹理/纯色着色器：顶点 (x,y,u,v) + 每顶点 ARGB 颜色。 */
class GlesShader {
    val program: Int
    val aPos: Int
    val aUv: Int
    val aColor: Int
    val uMvp: Int
    val uTex: Int
    val uUseTex: Int

    init {
        val vs = """attribute vec2 aPos;
attribute vec2 aUv;
attribute vec4 aColor;
uniform mat4 uMvp;
varying vec2 vUv;
varying vec4 vColor;
void main(){
  vUv = aUv; vColor = aColor;
  gl_Position = uMvp * vec4(aPos, 0.0, 1.0);
}"""
        val fs = """precision mediump float;
varying vec2 vUv;
varying vec4 vColor;
uniform sampler2D uTex;
uniform float uUseTex;
void main(){
  vec4 c = mix(vColor, vColor * texture2D(uTex, vUv), uUseTex);
  gl_FragColor = c;
}"""
        val v = compile(GLES20.GL_VERTEX_SHADER, vs)
        val f = compile(GLES20.GL_FRAGMENT_SHADER, fs)
        program = GLES20.glCreateProgram()
        GLES20.glAttachShader(program, v)
        GLES20.glAttachShader(program, f)
        GLES20.glLinkProgram(program)
        val ok = IntArray(1)
        GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, ok, 0)
        if (ok[0] == 0) throw RuntimeException("GLES program link: " + GLES20.glGetProgramInfoLog(program))
        GLES20.glDeleteShader(v); GLES20.glDeleteShader(f)
        aPos = GLES20.glGetAttribLocation(program, "aPos")
        aUv = GLES20.glGetAttribLocation(program, "aUv")
        aColor = GLES20.glGetAttribLocation(program, "aColor")
        uMvp = GLES20.glGetUniformLocation(program, "uMvp")
        uTex = GLES20.glGetUniformLocation(program, "uTex")
        uUseTex = GLES20.glGetUniformLocation(program, "uUseTex")
    }

    private fun compile(type: Int, src: String): Int {
        val s = GLES20.glCreateShader(type)
        GLES20.glShaderSource(s, src)
        GLES20.glCompileShader(s)
        val ok = IntArray(1)
        GLES20.glGetShaderiv(s, GLES20.GL_COMPILE_STATUS, ok, 0)
        if (ok[0] == 0) throw RuntimeException("GLES shader compile: " + GLES20.glGetShaderInfoLog(s))
        return s
    }
}
