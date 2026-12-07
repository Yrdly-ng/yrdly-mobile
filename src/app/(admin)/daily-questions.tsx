import React,{useCallback,useState} from 'react';
import {ActivityIndicator,Alert,ScrollView,Text,TextInput,TouchableOpacity,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useRouter} from 'expo-router';
import {useUnistyles} from 'react-native-unistyles';
import {api} from '../../lib/network/api';

type Prompt={id:string;prompt_date:string;question:string;category:string;status:string;push_title:string|null;push_body:string|null};
const categories=['neighbourhood','businesses','food','services','events','community'];
export default function AdminDailyQuestionsScreen(){
 const {theme}=useUnistyles();const router=useRouter();const [items,setItems]=useState<Prompt[]>([]);
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [message,setMessage]=useState('');
 const [date,setDate]=useState('');const [question,setQuestion]=useState('');const [category,setCategory]=useState('neighbourhood');
 const [editing,setEditing]=useState<string|null>(null);
 const refresh=useCallback(async()=>{const d=await api.get<{prompts:Prompt[]}>('/api/daily-prompts/admin');setItems(d.prompts||[])},[]);
 useFocusEffect(useCallback(()=>{let active=true;setLoading(true);setError('');refresh().catch(e=>{if(active)setError(e.message||'Could not load questions')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[refresh]));
 const run=async(body:Record<string,unknown>,success:string)=>{if(busy)return;setBusy(true);setError('');setMessage('');try{await api.post('/api/daily-prompts/admin',body);await refresh();setMessage(success);setEditing(null);setQuestion('');setDate('')}catch(e){setError(e instanceof Error?e.message:'Action failed')}finally{setBusy(false)}};
 const startEdit=(p:Prompt)=>{setEditing(p.id);setQuestion(p.question);setCategory(p.category)};
 const field=(label:string,value:string,onChangeText:(v:string)=>void,placeholder:string,multiline=false)=><View style={{gap:6}}><Text style={{color:theme.colors.TEXT_PRIMARY,fontFamily:'Inter-SemiBold',fontSize:13}}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={theme.colors.MUTED} multiline={multiline} textAlignVertical={multiline?'top':'center'} style={{minHeight:multiline?92:48,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,borderRadius:13,padding:12,color:theme.colors.TEXT_PRIMARY,backgroundColor:theme.colors.SURFACE}}/></View>;
 const button=(label:string,onPress:()=>void,primary=false,disabled=false)=><TouchableOpacity disabled={disabled||busy} onPress={onPress} style={{minHeight:42,paddingHorizontal:15,borderRadius:22,justifyContent:'center',alignItems:'center',backgroundColor:primary?theme.colors.G:theme.colors.SURFACE,borderWidth:primary?0:1,borderColor:theme.colors.GLASS_BORDER,opacity:disabled||busy?.45:1}}><Text style={{fontFamily:'Inter-SemiBold',fontSize:12,color:primary?'#000':theme.colors.TEXT_PRIMARY}}>{label}</Text></TouchableOpacity>;
 return <SafeAreaView edges={['top','bottom']} style={{flex:1,backgroundColor:theme.colors.DARK}}>
  <ScrollView contentContainerStyle={{padding:18,paddingBottom:40,gap:16}}>
   <TouchableOpacity onPress={()=>router.back()} style={{minHeight:42,justifyContent:'center'}}><Text style={{color:theme.colors.MUTED}}>‹ Admin Centre</Text></TouchableOpacity>
   <View style={{gap:5}}><Text style={{fontFamily:'Outfit-Bold',fontSize:25,color:theme.colors.TEXT_PRIMARY}}>Daily Questions</Text><Text style={{fontSize:13,lineHeight:19,color:theme.colors.MUTED}}>Create and curate the Nigeria-local daily neighbourhood question queue.</Text></View>
   <View style={{padding:15,borderRadius:18,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,backgroundColor:theme.colors.SURFACE,gap:12}}>
    <Text style={{fontFamily:'Outfit-Bold',fontSize:17,color:theme.colors.TEXT_PRIMARY}}>{editing?'Edit question draft':'Create a question draft'}</Text>
    {field('Question date (YYYY-MM-DD)',date,v=>setDate(v),'2026-12-04')}
    {field('Question',question,setQuestion,'Write a question (12–300 characters)',true)}
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>{categories.map(c=><TouchableOpacity key={c} onPress={()=>setCategory(c)} style={{paddingHorizontal:11,paddingVertical:8,borderRadius:18,backgroundColor:category===c?theme.colors.G:theme.colors.DARK,borderWidth:1,borderColor:theme.colors.GLASS_BORDER}}><Text style={{fontSize:11,color:category===c?'#000':theme.colors.TEXT_PRIMARY}}>{c}</Text></TouchableOpacity>)}</View>
    <View style={{flexDirection:'row',gap:8}}>{button(editing?'Save changes':'Save draft',()=>void run(editing?{action:'edit',id:editing,question,category}:{action:'create',date,question,category},editing?'Draft updated':'Draft created',),true,question.trim().length<12||(!editing&&!/^\d{4}-\d{2}-\d{2}$/.test(date)))}{editing?button('Cancel',()=>{setEditing(null);setQuestion('')}):null}</View>
   </View>
   {!!error&&<Text accessibilityRole="alert" style={{color:'#ff7777'}}>{error}</Text>}{!!message&&<Text style={{color:theme.colors.G}}>{message}</Text>}
   <Text style={{fontFamily:'Outfit-Bold',fontSize:18,color:theme.colors.TEXT_PRIMARY}}>Editorial queue · {items.length}</Text>
   {loading?<ActivityIndicator color={theme.colors.ACTION}/>:items.length===0?<Text style={{color:theme.colors.MUTED}}>No scheduled questions yet.</Text>:items.map(p=><View key={p.id} style={{padding:15,borderRadius:17,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,backgroundColor:theme.colors.SURFACE,gap:9}}>
    <View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><Text style={{fontSize:11,color:theme.colors.MUTED}}>{p.prompt_date} · {p.category}</Text><Text style={{fontSize:11,color:p.status==='approved'?theme.colors.G:theme.colors.MUTED}}>{p.status.toUpperCase()}</Text></View>
    <Text style={{fontFamily:'Inter-SemiBold',fontSize:14,lineHeight:21,color:theme.colors.TEXT_PRIMARY}}>{p.question}</Text>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
     {p.status==='draft'&&<>{button('Edit',()=>startEdit(p))}{button('Approve',()=>Alert.alert('Approve question?', 'This makes the question eligible for its scheduled date.',[{text:'Cancel',style:'cancel'},{text:'Approve',onPress:()=>void run({action:'approve',id:p.id},'Question approved.')}]),true)}</>}
     {p.status==='approved'&&button('Pause',()=>Alert.alert('Pause question?', 'This removes the question from public view.',[{text:'Cancel',style:'cancel'},{text:'Pause',style:'destructive',onPress:()=>void run({action:'pause',id:p.id},'Question paused.')}]))}
    </View>
   </View>)}
  </ScrollView>
 </SafeAreaView>;
}
