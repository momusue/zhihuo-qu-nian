Add-Type -AssemblyName System.Drawing
$base = "C:\Users\Admin（无密码）\Desktop\大战年兽\游戏\assets"
$tmp  = Join-Path $env:TEMP "npcgen"

# 先转成 32 位 ARGB（原图是 24 位 RGB，没有 alpha 通道，直接写 alpha 会被丢弃）
$fmt32 = [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
function ToArgb($src) {
  $cv = New-Object System.Drawing.Bitmap($src.Width,$src.Height,$fmt32)
  $g = [System.Drawing.Graphics]::FromImage($cv)
  $g.DrawImage($src,0,0,$src.Width,$src.Height)
  $g.Dispose(); $src.Dispose()
  return $cv
}

function Remove-Bg($bmp) {
  $w=$bmp.Width; $h=$bmp.Height
  $rect=New-Object System.Drawing.Rectangle 0,0,$w,$h
  $data=$bmp.LockBits($rect,[System.Drawing.Imaging.ImageLockMode]::ReadWrite,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $bytes=New-Object byte[] ($data.Stride*$h)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0,$bytes,0,$bytes.Length)
  $stride=$data.Stride
  # 连通域：从四边出发，把与边角背景色相近的像素标透明
  $bgR=$bytes[2];$bgG=$bytes[1];$bgB=$bytes[0]
  $seen=New-Object bool[] ($w*$h)
  $queue=New-Object System.Collections.Generic.Queue[int]
  for($x=0;$x -lt $w;$x++){ $queue.Enqueue($x); $queue.Enqueue(($h-1)*$w+$x) }
  for($y=0;$y -lt $h;$y++){ $queue.Enqueue($y*$w); $queue.Enqueue($y*$w+$w-1) }
  while($queue.Count -gt 0){
    $i=$queue.Dequeue()
    if($seen[$i]){ continue }
    $seen[$i]=$true
    $o=$i*4
    $dr=$bytes[$o+2]-$bgR;$dg=$bytes[$o+1]-$bgG;$db=$bytes[$o]-$bgB
    if([Math]::Abs($dr)+[Math]::Abs($dg)+[Math]::Abs($db) -gt 60){ continue }
    $bytes[$o+3]=0
    $y=[Math]::Floor($i/$w);$x=$i%$w
    if($x -gt 0){$queue.Enqueue($i-1)}
    if($x -lt $w-1){$queue.Enqueue($i+1)}
    if($y -gt 0){$queue.Enqueue($i-$w)}
    if($y -lt $h-1){$queue.Enqueue($i+$w)}
  }
  # 兜底：接近纯白的残留背景点透明
  for($y=0;$y -lt $h;$y++){
    for($x=0;$x -lt $w;$x++){
      $o=$y*$stride+$x*4
      if($bytes[$o+2] -ge 245 -and $bytes[$o+1] -ge 245 -and $bytes[$o] -ge 245){ $bytes[$o+3]=0 }
    }
  }
  [System.Runtime.InteropServices.Marshal]::Copy($bytes,0,$data.Scan0,$bytes.Length)
  $bmp.UnlockBits($data)
}

function Crop-Alpha($bmp){
  $w=$bmp.Width;$h=$bmp.Height
  $rect=New-Object System.Drawing.Rectangle 0,0,$w,$h
  $data=$bmp.LockBits($rect,[System.Drawing.Imaging.ImageLockMode]::ReadOnly,[System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $bytes=New-Object byte[] ($data.Stride*$h)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0,$bytes,0,$bytes.Length)
  $stride=$data.Stride
  $minX=$w;$minY=$h;$maxX=0;$maxY=0
  for($y=0;$y -lt $h;$y++){
    for($x=0;$x -lt $w;$x++){
      if($bytes[$y*$stride+$x*4+3] -gt 12){
        if($x -lt $minX){$minX=$x};if($x -gt $maxX){$maxX=$x}
        if($y -lt $minY){$minY=$y};if($y -gt $maxY){$maxY=$y}
      }
    }
  }
  $bmp.UnlockBits($data)
  if($maxX -lt $minX){ return $bmp }
  return $bmp.Clone((New-Object System.Drawing.Rectangle $minX,$minY,($maxX-$minX+1),($maxY-$minY+1)),$bmp.PixelFormat)
}

function Build($src,$dst,$tw,$th,$removeBg){
  $bmp=ToArgb([System.Drawing.Bitmap]::FromFile((Join-Path $tmp $src)))
  if($removeBg){ Remove-Bg $bmp }
  $bmp=Crop-Alpha $bmp
  $cv=New-Object System.Drawing.Bitmap($tw,$th,$fmt32)
  $g=[System.Drawing.Graphics]::FromImage($cv)
  $g.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)
  $scale=[Math]::Min(($tw-16)/$bmp.Width,($th-16)/$bmp.Height)
  $nw=[int]($bmp.Width*$scale);$nh=[int]($bmp.Height*$scale)
  $dx=[int](($tw-$nw)/2);$dy=$th-$nh-6
  $g.DrawImage($bmp,$dx,$dy,$nw,$nh)
  $g.Dispose();$bmp.Dispose()
  $cv.Save((Join-Path $base "npc\$dst"),[System.Drawing.Imaging.ImageFormat]::Png)
  $cv.Dispose()
  Write-Host "$dst -> ${tw}x${th}"
}

Build "father_raw.png"   "father.png"    220 260 $true
Build "grandma_raw.png"   "grandma.png"  220 260 $false
Build "dog_raw.png"       "dog_lying.png" 280 190 $true
