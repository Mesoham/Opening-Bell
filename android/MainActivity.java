package in.openingbell.dashboard;

import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private String csvText;
    private static WebResourceResponse response(String type, InputStream data) {
        return new WebResourceResponse(type, "UTF-8", data);
    }
    private static WebResourceResponse denied() {
        WebResourceResponse r=response("text/plain",new ByteArrayInputStream(new byte[0]));
        r.setStatusCodeAndReasonPhrase(403,"Unavailable");
        return r;
    }
    private WebResourceResponse resource(WebResourceRequest r) {
        Uri uri=r.getUrl();
        if(!"https".equals(uri.getScheme()) || !HOST.equals(uri.getAuthority()))return denied();
        try {
            if("/index.html".equals(uri.getPath()))return response("text/html",getAssets().open("index.html"));
            String path=uri.getPath(),symbol=uri.getQueryParameter("s");
            boolean upstox="/upstox".equals(path);
            boolean holdings=upstox||"/holdings".equals(path);
            if(!holdings && (!("/query1".equals(path)||"/query2".equals(path)) || symbol==null ||
               !symbol.matches("(\\^(NSEI|NSEBANK|BSESN)|[A-Z0-9&-]{1,24}\\.(NS|BO))")))return denied();
            URL url=new URL(upstox?"https://api.upstox.com/v2/portfolio/long-term-holdings":holdings?"https://api.dhan.co/v2/holdings":"https:/"+path+".finance.yahoo.com/v8/finance/chart/"+Uri.encode(symbol)+"?interval=5m&range=1d");
            HttpsURLConnection conn=(HttpsURLConnection)url.openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                if(holdings){
                    conn.setUseCaches(false);
                    for(String k:r.getRequestHeaders().keySet())
                        if(k.equalsIgnoreCase(upstox?"Authorization":"access-token"))conn.setRequestProperty(upstox?"Authorization":"access-token",r.getRequestHeaders().get(k));
                }
                conn.setConnectTimeout(2500);conn.setReadTimeout(2800);
                conn.setRequestProperty("User-Agent","Mozilla/5.0");
                if(conn.getResponseCode()!=200)return denied();
                try(InputStream in=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    byte[] buf=new byte[8192];int n;
                    while((n=in.read(buf))!=-1){
                        if(out.size()+n>1048576)return denied();
                        out.write(buf,0,n);
                    }
                    return response("application/json",new ByteArrayInputStream(out.toByteArray()));
                }
            }finally{conn.disconnect();}
        }catch(Exception ignored){return denied();}
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        web=new WebView(this);
        if(android.os.Build.VERSION.SDK_INT>=35){
            web.setOnApplyWindowInsetsListener(new android.view.View.OnApplyWindowInsetsListener(){public WindowInsets onApplyWindowInsets(android.view.View v, WindowInsets insets){
                android.graphics.Insets pad=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(pad.left,pad.top,pad.right,pad.bottom);
                return insets;}
            });
        }
        web.setBackgroundColor(0xff090b18);
        setContentView(web);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest r){
                if(r.hasGesture() && "mailto:chowdhurysoham007@gmail.com?subject=Opening%20Bell%20support".equals(r.getUrl().toString())){
                    try{startActivity(new Intent(Intent.ACTION_SENDTO,r.getUrl()));}
                    catch(Exception e){Toast.makeText(MainActivity.this,"No email app found. Copy the email address instead.",Toast.LENGTH_LONG).show();}
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest r){
                return "GET".equals(r.getMethod())?resource(r):denied();
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(picker!=null)picker.onReceiveValue(null);
                picker=callback;
                try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),1);}
                catch(Exception e){picker.onReceiveValue(null);picker=null;}
                return true;
            }
        });
        web.addJavascriptInterface(new Object(){
            @JavascriptInterface public void creator(){
                try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://mesoham.github.io/Portfolio/")));}catch(Exception ignored){}
            }
            @JavascriptInterface public void exportCsv(String text){
                if(text==null||text.length()>65536||!text.startsWith("symbol,date,time,open,close"))return;
                runOnUiThread(new Runnable(){public void run(){
                    if(csvText!=null)return;
                    csvText=text;
                    try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv").putExtra(Intent.EXTRA_TITLE,"Opening-Bell.csv"),2);}
                    catch(Exception e){csvText=null;}}
                });
            }
        },"BellFiles");
        web.loadUrl("https://"+HOST+"/index.html");
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(code==1&&picker!=null){
            picker.onReceiveValue(uri==null?null:new Uri[]{uri});picker=null;
        }
        if(code==2&&csvText!=null){
            if(uri!=null)try(OutputStream out=getContentResolver().openOutputStream(uri)){
                out.write(csvText.getBytes(StandardCharsets.UTF_8));
                Toast.makeText(this,"CSV saved",Toast.LENGTH_SHORT).show();
            }catch(Exception e){Toast.makeText(this,"Could not save CSV",Toast.LENGTH_SHORT).show();}
            csvText=null;
        }
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(()=>{if(tour.open){finishGuide();return true}if(stockVerdict.open&&!pay.open&&!legalBox.open){stockVerdict.close();return true}if(inbox.open){inbox.close();return true}if(legalBox.open){legalBox.close();return true}if(maker.open){maker.close();return true}if(pay.open){pay.close();return true}if(menuVisible){drawer(false);return true}if(!suggestions.hidden){collapse();return true}if(panel!=='overview'){navigate('overview');return true}return false})()",new ValueCallback<String>(){public void onReceiveValue(String result){if(!"true".equals(result))finish();}});
    }
    @Override protected void onDestroy(){web.destroy();super.onDestroy();}
}
