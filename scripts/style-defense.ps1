param([string]$Source = '', [string]$Output = '')
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
if(-not $Source){$Source=Join-Path $root 'docs/presentation/用户修改内容基线.pptx'}
if(-not $Output){$Output=Join-Path $root 'docs/presentation/TPMS_五分钟答辩_美化版.pptx'}
$assets=Join-Path $root 'docs/presentation/assets'
function RGB([string]$hex){return [Convert]::ToInt32($hex.Substring(0,2),16)+256*[Convert]::ToInt32($hex.Substring(2,2),16)+65536*[Convert]::ToInt32($hex.Substring(4,2),16)}
$green=RGB '163D35';$cream=RGB 'F7F5EF';$gold=RGB 'BA985A';$muted=RGB '64796F';$white=RGB 'FFFFFF';$light=RGB 'E4EBE4'
function Text($slide,$str,$x,$y,$w,$h,$size,$color,$bold=$false){
 $s=$slide.Shapes.AddTextbox(1,$x,$y,$w,$h)
 $s.TextFrame.MarginLeft=0;$s.TextFrame.MarginRight=0;$s.TextFrame.MarginTop=0;$s.TextFrame.MarginBottom=0
 $s.TextFrame.TextRange.Text=$str;$s.TextFrame.TextRange.Font.Name='Microsoft YaHei';$s.TextFrame.TextRange.Font.NameFarEast='微软雅黑';$s.TextFrame.TextRange.Font.Size=$size;$s.TextFrame.TextRange.Font.Color.RGB=$color
 if($bold){$s.TextFrame.TextRange.Font.Bold=-1};return $s
}
function Rect($slide,$x,$y,$w,$h,$fill,$line=-1){$s=$slide.Shapes.AddShape(1,$x,$y,$w,$h);$s.Fill.Solid();$s.Fill.ForeColor.RGB=$fill;if($line -eq -1){$s.Line.Visible=0}else{$s.Line.ForeColor.RGB=$line;$s.Line.Weight=.8};return $s}
function PictureFit($slide,$file,$x,$y,$w,$h){
 $im=[Drawing.Image]::FromFile($file);$ratio=$im.Width/$im.Height;$im.Dispose();if($w/$h -gt $ratio){$pw=$h*$ratio;$ph=$h}else{$pw=$w;$ph=$w/$ratio}
 return $slide.Shapes.AddPicture($file,0,-1,$x+($w-$pw)/2,$y+($h-$ph)/2,$pw,$ph)
}
Add-Type -AssemblyName System.Drawing
$app=New-Object -ComObject PowerPoint.Application
$pres=$null
try{
 $pres=$app.Presentations.Open($Source,0,0,0)
 # Recolor editable user-authored objects, preserving wording, locations, media and notes.
 foreach($slide in $pres.Slides){
  $slide.FollowMasterBackground=0;$slide.Background.Fill.Solid();$slide.Background.Fill.ForeColor.RGB=$cream
  foreach($sh in $slide.Shapes){
   if($sh.HasTable -eq -1){
    $tb=$sh.Table
    for($r=1;$r -le $tb.Rows.Count;$r++){for($c=1;$c -le $tb.Columns.Count;$c++){
     $cell=$tb.Cell($r,$c).Shape;$cell.Fill.Solid();$cell.TextFrame.TextRange.Font.Name='Microsoft YaHei'
     if($r -eq 1){$cell.Fill.ForeColor.RGB=$green;$cell.TextFrame.TextRange.Font.Color.RGB=$white}else{$cell.Fill.ForeColor.RGB=$(if($r%2 -eq 0){$white}else{$light});$cell.TextFrame.TextRange.Font.Color.RGB=$green}
    }}
   } elseif($sh.HasTextFrame -eq -1 -and $sh.TextFrame.HasText -eq -1){
    $old=$sh.TextFrame.TextRange.Font.Color.RGB
    if($old -ne $white){$sh.TextFrame.TextRange.Font.Color.RGB=$green}
    if($slide.SlideIndex -eq 9 -and $sh.TextFrame.TextRange.Text.Trim() -match '^0[1-4]$'){$sh.TextFrame.TextRange.Font.Color.RGB=$white}
   }
   if($sh.Type -eq 1 -or $sh.Type -eq 9){
    if($sh.Line.Visible -eq -1){$sh.Line.ForeColor.RGB=$muted}
    if($sh.Type -eq 1 -and $sh.Fill.Visible -eq -1){if($sh.Fill.ForeColor.RGB -eq 1118481){$sh.Fill.ForeColor.RGB=$green}else{$sh.Fill.ForeColor.RGB=$white}}
   }
  }
  if($slide.SlideIndex -gt 1){
   $stripe=Rect $slide 0 0 9 540 $green;$stripe.ZOrder(1)
   $ring=$slide.Shapes.AddShape(9,856,-58,160,160);$ring.Fill.Visible=0;$ring.Line.ForeColor.RGB=$gold;$ring.Line.Transparency=.82;$ring.Line.Weight=2;$ring.ZOrder(1)
   foreach($i in 0..5){$bar=Rect $slide (800+$i*10) 503 3 (10+($i%3)*5) $gold;$bar.Fill.Transparency=.7;$bar.ZOrder(1)}
  }
 }
 # Cover: reuse the original supplied photograph; retain the user's cover content.
 $s=$pres.Slides.Item(1)
 for($i=$s.Shapes.Count;$i -ge 1;$i--){$s.Shapes.Item($i).Delete()}
 $s.Background.Fill.ForeColor.RGB=$green
 $im=$s.Shapes.AddPicture((Join-Path $assets 'cover-library.jpeg'),0,-1,410,0,920,540)
 # Crop to the right-side image frame, keeping the source photograph undistorted.
 $im.PictureFormat.CropLeft=120;$im.PictureFormat.CropRight=250;$im.Left=410;$im.Top=0;$im.Width=550;$im.Height=540
 $panel=Rect $s 0 0 520 540 $green
 [void](Text $s 'TPMS' 44 67 440 66 55 $white $true)
 [void](Text $s '教学过程管理系统' 46 153 450 52 32 $white $true)
 [void](Text $s 'Teaching Process Management System' 47 214 443 30 16 (RGB 'D3DCD3'))
 [void](Text $s "学生发起事务`n教师掌握教学情况`n教务统一审批与维护" 48 285 420 110 20 $white)
 [void](Text $s '少转发消息，少重复核对，进展可追踪' 48 421 430 30 17 (RGB 'DECBA3'))
 $labels=@('申请','处理状态','结果反馈')
 for($i=0;$i -lt 3;$i++){[void](Rect $s (48+$i*146) 477 128 34 $green (RGB '80988C'));$q=Text $s $labels[$i] (48+$i*146) 483 128 25 15 $white;$q.TextFrame.TextRange.ParagraphFormat.Alignment=2}
 # Scenario page: three actual result snapshots, no new video.
 $s=$pres.Slides.Item(8)
 for($i=$s.Shapes.Count;$i -ge 1;$i--){$s.Shapes.Item($i).Delete()}
 $s.Background.Fill.ForeColor.RGB=$cream
 [void](Rect $s 0 0 9 540 $green)
 [void](Text $s '其他操作场景与验证结果' 40 30 880 46 28 $green $true)
 $ys=@(108,245,382)
 $heads=@('请假有回应','名额不超额','阅读不重复')
 $subs=@("提交请假，等待审批`n收到结果通知", "两人争最后一个名额`n一人成功，另一人收到提示", "同一学生再次打开通知`n已读人数保持不变")
 for($i=0;$i -lt 3;$i++){
  [void](Rect $s 40 $ys[$i] 880 119 $white)
  [void](Rect $s 40 $ys[$i] 4 119 $gold)
  [void](Text $s $heads[$i] 58 ($ys[$i]+13) 215 30 21 $green $true)
  [void](Text $s $subs[$i] 58 ($ys[$i]+50) 215 55 14 $muted)
 }
 [void](PictureFit $s (Join-Path $assets 'leave-approved.png') 287 116 620 103)
 [void](PictureFit $s (Join-Path $assets 'last-seat.png') 287 250 620 76)
 [void](PictureFit $s (Join-Path $assets 'last-seat-rejected.png') 745 327 151 31)
 [void](PictureFit $s (Join-Path $assets 'receipt-summary.png') 287 389 620 32)
 [void](PictureFit $s (Join-Path $assets 'receipt-row.png') 287 423 620 72)
 [void](Text $s '8' 905 514 20 18 10 $muted)
 $pres.SaveAs($Output,24)
 $preview=Join-Path $root 'build/styled-preview';[void][IO.Directory]::CreateDirectory($preview)
 $pres.Export($preview,'PNG',1600,900)
 $pres.SaveAs([IO.Path]::ChangeExtension($Output,'.pdf'),32)
 Write-Output "Saved: $Output"
} finally {if($pres){$pres.Close()}}
# Do not quit PowerPoint: the user's own presentation is still open.
