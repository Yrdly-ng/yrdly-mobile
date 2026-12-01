import React,{useCallback,useState} from 'react';
import {View,Text,ScrollView,TouchableOpacity,ActivityIndicator,Share} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useLocalSearchParams,useRouter} from 'expo-router';
import {useUnistyles} from 'react-native-unistyles';
import {Feather} from '@expo/vector-icons';
import {api} from '../lib/network/api';
type Entry={id:string;author_name:string;text:string;title?:string;comment_count?:number};
type Challenge={id:string;title:string;prompt:string;description?:string;category:string;format:string;scope:string;state?:string;lga?:string;ward?:string;starts_at:string;ends_at:string;status:string;rules?:string;participant_count:number;reward?:{reward_type:string;network:string;data_size_mb?:number;value_kobo?:number;winner_count:number;terms:string}|null};
export default function DailyChallengeDetailScreen(){const {theme}=useUnistyles();const router=useRouter();const params=useLocalSearchParams<{id?:string}>();const id=Array.isArray(params.id)?params.id[0]:params.id;const [challenge,setChallenge]=useState<Challenge|null>(null);const [entries,setEntries]=useState<Entry[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 useFocusEffect(useCallback(()=>{let active=true;setLoading(true);void api.get<{challenge:Challenge;submissions:Entry[]}>('/api/daily-challenges?id='+encodeURIComponent(id||'')).then(d=>{if(active){setChallenge(d.challenge);setEntries(d.submissions||[])}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Challenge unavailable')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[id]));
 const share=()=>{if(challenge)void Share.share({message:challenge.title+' — '+challenge.prompt+' https://app.yrdly.ng/challenges/'+challenge.id})};
 if(loading)return <SafeAreaView style={{flex:1,backgroundColor:theme.colors.DARK,justifyContent:'center',alignItems:'center'}}><ActivityIndicator color={theme.colors.G}/></SafeAreaView>;
 if(!challenge)return <SafeAreaView style={{flex:1,backgroundColor:theme.colors.DARK,padding:20}}><TouchableOpacity onPress={()=>router.back()}><Text style={{color:theme.colors.TEXT_PRIMARY}}>‹ Back</Text></TouchableOpacity><Text style={{color:theme.colors.MUTED,marginTop:20}}>{error||'Challenge unavailable'}</Text></SafeAreaView>;
 const open=challenge.status==='active'&&Date.parse(challenge.starts_at)<=Date.now()&&Date.parse(challenge.ends_at)>Date.now();
 return <SafeAreaView style={{flex:1,backgroundColor:theme.colors.DARK}}><ScrollView contentContainerStyle={{padding:18,paddingBottom:40}}>
 <TouchableOpacity onPress={()=>router.back()} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:theme.colors.MUTED}}>‹ All challenges</Text></TouchableOpacity>
 <View style={{padding:18,borderRadius:22,borderWidth:1,borderColor:'rgba(130,219,126,0.35)',backgroundColor:theme.colors.SURFACE,gap:12}}>
 <Text style={{fontFamily:'Inter-SemiBold',fontSize:11,color:theme.colors.G,textTransform:'uppercase'}}>{challenge.category} · {challenge.format} · {challenge.scope==='national'?'Nigeria':[challenge.ward,challenge.lga,challenge.state].filter(Boolean).join(', ')}</Text>
 <Text style={{fontFamily:'Outfit-Bold',fontSize:24,lineHeight:31,color:theme.colors.TEXT_PRIMARY}}>{challenge.title}</Text>
 <Text style={{fontFamily:'Inter',fontSize:14,lineHeight:22,color:theme.colors.TEXT_PRIMARY}}>{challenge.prompt}</Text>
 {!!challenge.description&&<Text style={{fontSize:13,lineHeight:20,color:theme.colors.MUTED}}>{challenge.description}</Text>}
 <Text style={{fontSize:12,color:theme.colors.MUTED}}>{challenge.participant_count} participants · Closes {new Date(challenge.ends_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})} WAT</Text>
 {challenge.reward&&<View style={{padding:12,borderRadius:14,borderWidth:1,borderColor:theme.colors.GLASS_BORDER}}><Text style={{fontFamily:'Inter-SemiBold',color:theme.colors.G}}>YRDLY-FUNDED {challenge.reward.reward_type.toUpperCase()} GIVEAWAY</Text><Text style={{color:theme.colors.TEXT_PRIMARY,marginTop:5}}>{challenge.reward.reward_type==='airtime'?'₦'+((challenge.reward.value_kobo||0)/100).toLocaleString('en-NG')+' airtime':challenge.reward.data_size_mb+' MB data'} · {challenge.reward.network} · {challenge.reward.winner_count} winner(s)</Text><Text style={{fontSize:12,color:theme.colors.MUTED,marginTop:5}}>{challenge.reward.terms}</Text></View>}
 {!!challenge.rules&&<Text style={{fontSize:13,lineHeight:20,color:theme.colors.MUTED}}>How to participate: {challenge.rules}</Text>}
 <View style={{flexDirection:'row',gap:10,flexWrap:'wrap'}}>{open&&<TouchableOpacity onPress={()=>router.push({pathname:'/create-post',params:{dailyChallenge:challenge.id}} as any)} style={{backgroundColor:theme.colors.G,paddingHorizontal:17,paddingVertical:12,borderRadius:22}}><Text style={{fontFamily:'Outfit-Bold',color:'#000'}}>Submit your entry</Text></TouchableOpacity>}<TouchableOpacity onPress={share} style={{borderWidth:1,borderColor:theme.colors.GLASS_BORDER,paddingHorizontal:16,paddingVertical:12,borderRadius:22}}><Text style={{color:theme.colors.TEXT_PRIMARY}}>Share challenge</Text></TouchableOpacity></View>
 </View>
 <Text style={{fontFamily:'Outfit-Bold',fontSize:19,color:theme.colors.TEXT_PRIMARY,marginTop:22,marginBottom:12}}>Community entries</Text>
 {entries.length===0?<Text style={{color:theme.colors.MUTED}}>No approved entries yet. Be the first to join.</Text>:entries.map(e=><TouchableOpacity key={e.id} onPress={()=>router.push('/posts/'+e.id as any)} style={{padding:15,marginBottom:10,borderRadius:17,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,backgroundColor:theme.colors.SURFACE,gap:8}}><Text style={{fontFamily:'Inter-SemiBold',color:theme.colors.TEXT_PRIMARY}}>{e.author_name||'YRDLY member'}</Text>{!!e.title&&<Text style={{fontFamily:'Inter-SemiBold',color:theme.colors.TEXT_PRIMARY}}>{e.title}</Text>}<Text style={{fontSize:13,lineHeight:20,color:theme.colors.TEXT_PRIMARY}}>{e.text}</Text><Text style={{fontSize:12,color:theme.colors.G}}>Join conversation · {e.comment_count||0} comments</Text></TouchableOpacity>)}
 </ScrollView></SafeAreaView>;
}
