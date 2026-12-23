$ErrorActionPreference = "Stop"
$in  = "C:\Users\Admin（无密码）\Desktop\山河在苏醒_耳聆网_[声音ID：43903].wav"
$out = "C:\Users\Admin（无密码）\Desktop\大战年兽\游戏\assets\audio\bgm_intro.wav"

Add-Type -TypeDefinition @'
using System;
using System.IO;
public static class WavMono {
  public static string Conv(string inPath, string outPath, int targetRate) {
    byte[] b = File.ReadAllBytes(inPath);
    int pos = 12, sr = 0, ch = 0, bits = 0, dataOff = -1, dataLen = 0;
    while (pos + 8 <= b.Length) {
      string id = System.Text.Encoding.ASCII.GetString(b, pos, 4);
      int sz = BitConverter.ToInt32(b, pos + 4);
      if (id == "fmt ") {
        ch = BitConverter.ToUInt16(b, pos + 10);
        sr = BitConverter.ToInt32(b, pos + 12);
        bits = BitConverter.ToUInt16(b, pos + 22);
      } else if (id == "data") {
        dataOff = pos + 8; dataLen = sz;
        if (dataOff + dataLen > b.Length) dataLen = b.Length - dataOff;
        break;
      }
      pos += 8 + sz + (sz % 2);
    }
    if (dataOff < 0 || bits != 16 || ch < 1) return "unsupported fmt=" + bits + " ch=" + ch;
    int frames = dataLen / (2 * ch);
    short[] mono = new short[frames];
    for (int i = 0; i < frames; i++) {
      int acc = 0;
      for (int c = 0; c < ch; c++) acc += BitConverter.ToInt16(b, dataOff + (i * ch + c) * 2);
      mono[i] = (short)(acc / ch);
    }
    double ratio = (double)sr / targetRate;
    int outFrames = (int)(frames / ratio);
    byte[] outData = new byte[outFrames * 2];
    for (int i = 0; i < outFrames; i++) {
      double p = i * ratio;
      int i0 = (int)p; if (i0 >= frames) i0 = frames - 1;
      double f = p - i0;
      int i1 = (i0 + 1 < frames) ? i0 + 1 : frames - 1;
      double v = mono[i0] * (1 - f) + mono[i1] * f;
      if (v > 32767) v = 32767; if (v < -32768) v = -32768;
      short sv = (short)v;
      outData[i * 2] = (byte)(sv & 0xFF);
      outData[i * 2 + 1] = (byte)((sv >> 8) & 0xFF);
    }
    using (FileStream fs = new FileStream(outPath, FileMode.Create)) {
      using (BinaryWriter w = new BinaryWriter(fs)) {
        int dataSize = outData.Length;
        w.Write(System.Text.Encoding.ASCII.GetBytes("RIFF"));
        w.Write(36 + dataSize);
        w.Write(System.Text.Encoding.ASCII.GetBytes("WAVE"));
        w.Write(System.Text.Encoding.ASCII.GetBytes("fmt "));
        w.Write(16); w.Write((short)1); w.Write((short)1); w.Write(targetRate);
        w.Write(targetRate * 2); w.Write((short)2); w.Write((short)16);
        w.Write(System.Text.Encoding.ASCII.GetBytes("data"));
        w.Write(dataSize);
        w.Write(outData);
      }
    }
    return "ok src=" + sr + "Hz/" + ch + "ch frames=" + frames + " out=" + targetRate + "Hz mono frames=" + outFrames + " bytes=" + outData.Length;
  }
}
'@

$r = [WavMono]::Conv($in, $out, 44100)
Write-Host $r
if (Test-Path $out) { "size MB: {0:N1}" -f ((Get-Item $out).Length / 1MB) }
