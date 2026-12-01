import React,{useCallback,useState} from 'react';
import {View,Text,TouchableOpacity} from 'react-native';
import {useUnistyles} from 'react-native-unistyles';
import {useFocusEffect,useRouter} from 'expo-router';
import {Feather} from '@expo/vector-icons';
import {api} from '../../lib/network/api';
type Challenge={id:string;title:string;prompt:string;category:string;format:string};
export default function DailyChallengesCard(){const {theme}=useUnistyles();const router=useRouter();const [challenge,setChallenge]=useState<Challenge|null>(null);
 useFocusEffect(useCallback(()=>{let active=true;void api.get<{challenges:Challenge[]}>('/api/daily-challenges').then(d=>{if(active)setChallenge(d.challenges?.[0]||null)}).catch(()=>{if(active)setChallenge(null)});return()=>{active=false}},[]));
 if(!challenge)return <TouchableOpacity onPress={()=>router.push('/daily-challenges' as any)} style={{marginHorizontal:20,marginTop:4,marginBottom:16,padding:15,borderRadius:18,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,backgroundColor:theme.colors.SURFACE,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={{fontFamily:'Inter-SemiBold',fontSize:13,color:theme.colors.TEXT_PRIMARY}}>Explore Daily Challenges</Text><Feather name="chevron-right" size={17} color={theme.colors.MUTED}/></TouchableOpacity>;
 return <View style={{marginHorizontal:20,marginTop:4,marginBottom:16,padding:18,backgroundColor:theme.colors.SURFACE,borderWidth:1,borderColor:'rgba(130,219,126,0.35)',borderRadius:22}}>
 <View style={{flexDirection:'row',alignItems:'center',gap:8,marginBottom:9}}><Feather name="award" size={17} color={theme.colors.G}/><Text style={{fontFamily:'Inter-SemiBold',fontSize:11,letterSpacing:0.7,color:theme.colors.G}}>YRDLY COMMUNITY CHALLENGE</Text></View>
 <Text style={{fontFamily:'Outfit-Bold',fontSize:18,lineHeight:25,color:theme.colors.TEXT_PRIMARY}}>{challenge.title}</Text>
 <Text numberOfLines={2} style={{fontFamily:'Inter',fontSize:12,color:theme.colors.MUTED,marginTop:7}}>{challenge.prompt}</Text>
 <TouchableOpacity accessibilityRole="button" accessibilityLabel="Join YRDLY challenge" onPress={()=>router.push({pathname:'/daily-challenge-detail',params:{id:challenge.id}} as any)} style={{marginTop:14,alignSelf:'flex-start',backgroundColor:theme.colors.G,paddingVertical:11,paddingHorizontal:17,borderRadius:20}}><Text style={{fontFamily:'Outfit-Bold',fontSize:13,color:'#000'}}>Explore challenge</Text></TouchableOpacity>
 </View>;
}
